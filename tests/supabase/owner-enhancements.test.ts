import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSqlClient } from '@/lib/db/client';

/**
 * CR-012 on a real Postgres (the version staging runs): migration 20261207000000_owner_enhancements.sql
 * (data-model.md §2.8). The checks on `app_user.display_name`, `agent.colour` and `thread.pinned_at`, and the
 * deferred pin limit of RULE-080, including two pins committed at the same moment (EC-084), which PGlite cannot
 * show because it runs one transaction at a time. Needs only SUPABASE_DB_URL (a database with this repository's
 * migrations).
 */
const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error('SUPABASE_DB_URL is not set (run supabase status -o env)');

const sql = createSqlClient(url, 6);
const account = randomUUID();
const userId = randomUUID();
const email = `cr012-${userId}@example.test`;
let agentId = '';

beforeAll(async () => {
  await sql`insert into public.account (id, name) values (${account}, 'CR-012 CI')`;
  await sql`insert into auth.users (id, email) values (${userId}, ${email})`;
  await sql`insert into public.app_user (id, account_id, email) values (${userId}, ${account}, ${email})`;
  const [agent] = await sql<{ id: string }[]>`
    insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar)
    values (${account}, 'cr012-colour', 'Colour', 'لون', 'Role', 'دور') returning id`;
  agentId = agent!.id;
});
afterAll(async () => {
  await sql`delete from public.thread where account_id = ${account}`;
  await sql`delete from public.agent where account_id = ${account}`;
  await sql`delete from public.app_user where id = ${userId}`;
  await sql`delete from auth.users where id = ${userId}`;
  await sql`delete from public.account where id = ${account}`;
  await sql.end();
});

async function newThreads(n: number): Promise<string[]> {
  const ids: string[] = [];
  for (let i = 0; i < n; i++) {
    const [row] = await sql<{ id: string }[]>`
      insert into public.thread (account_id, title) values (${account}, ${`CR-012 ${i}`}) returning id`;
    ids.push(row!.id);
  }
  return ids;
}

async function pinnedCount(): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from public.thread where account_id = ${account} and pinned and trashed_at is null`;
  return row!.n;
}

const pin = (id: string) => sql`update public.thread set pinned = true, pinned_at = now() where id = ${id}`;

describe('CR-012 app_user.display_name (real Postgres)', () => {
  it('TC-251 RULE-081 null by default; 1 to 60 trimmed characters are stored, mixed scripts and emoji included', async () => {
    const [row] = await sql<{ display_name: string | null }[]>`
      select display_name from public.app_user where id = ${userId}`;
    expect(row!.display_name).toBeNull();
    for (const name of ['M', 'Moaaz', 'محمد Moaaz', '🙂 Moaaz', 'م'.repeat(60)]) {
      await sql`update public.app_user set display_name = ${name} where id = ${userId}`;
      const [saved] = await sql<{ display_name: string }[]>`
        select display_name from public.app_user where id = ${userId}`;
      expect(saved!.display_name).toBe(name);
    }
    await sql`update public.app_user set display_name = null where id = ${userId}`;
  });

  it('TC-251 RULE-081 empty, untrimmed, 61 characters and control characters are refused', async () => {
    for (const bad of ['', ' Moaaz', 'Moaaz ', 'a'.repeat(61), 'Mo\naaz', 'Mo\taaz', 'Mo\u0007az']) {
      await expect(
        sql`update public.app_user set display_name = ${bad} where id = ${userId}`,
      ).rejects.toMatchObject({ message: expect.stringContaining('app_user_display_name_check') });
    }
  });
});

describe('CR-012 agent.colour (real Postgres)', () => {
  it('TC-253 TC-254 FR-103 the 8 palette keys and null (automatic) are stored; anything else is refused', async () => {
    for (const colour of ['violet', 'amber', 'pink', 'rose', 'cyan', 'teal', 'lime', 'blue', null]) {
      await sql`update public.agent set colour = ${colour} where id = ${agentId}`;
      const [row] = await sql<
        { colour: string | null }[]
      >`select colour from public.agent where id = ${agentId}`;
      expect(row!.colour).toBe(colour);
    }
    for (const bad of ['orange', 'Lime', '', '#84cc16', 'finance']) {
      await expect(sql`update public.agent set colour = ${bad} where id = ${agentId}`).rejects.toMatchObject({
        message: expect.stringContaining('agent_colour_check'),
      });
    }
  });
});

describe('CR-012 thread.pinned_at and the pin limit (real Postgres)', () => {
  it('RULE-080 pinned and pinned_at always go together', async () => {
    const [id] = await newThreads(1);
    await expect(sql`update public.thread set pinned = true where id = ${id!}`).rejects.toMatchObject({
      message: expect.stringContaining('thread_pinned_at_matches'),
    });
    await expect(sql`update public.thread set pinned_at = now() where id = ${id!}`).rejects.toMatchObject({
      message: expect.stringContaining('thread_pinned_at_matches'),
    });
    await pin(id!);
    await sql`update public.thread set pinned = false, pinned_at = null where id = ${id!}`;
    await sql`delete from public.thread where account_id = ${account}`;
  });

  it('TC-268 RULE-080 ten pinned threads are allowed; the 11th is refused with PIN_LIMIT_REACHED at commit', async () => {
    const ids = await newThreads(12);
    for (const id of ids.slice(0, 10)) await pin(id);
    expect(await pinnedCount()).toBe(10);
    await expect(pin(ids[10]!)).rejects.toMatchObject({
      code: '23514',
      message: 'PIN_LIMIT_REACHED',
      hint: 'RULE-080',
    });
    expect(await pinnedCount()).toBe(10);
    // Swapping a pin inside one transaction works: the limit is checked at commit.
    await sql.begin(async (tx) => {
      await tx`update public.thread set pinned = false, pinned_at = null where id = ${ids[0]!}`;
      await tx`update public.thread set pinned = true, pinned_at = now() where id = ${ids[10]!}`;
    });
    expect(await pinnedCount()).toBe(10);
    await sql`delete from public.thread where account_id = ${account}`;
  });

  it('TC-269 RULE-080 a pinned thread in the Trash does not count; restoring it over the limit is refused', async () => {
    const ids = await newThreads(11);
    await pin(ids[10]!);
    await sql`update public.thread set trashed_at = now(), purge_at = now() + interval '30 days' where id = ${ids[10]!}`;
    for (const id of ids.slice(0, 10)) await pin(id);
    expect(await pinnedCount()).toBe(10);
    await expect(
      sql`update public.thread set trashed_at = null, purge_at = null where id = ${ids[10]!}`,
    ).rejects.toMatchObject({ message: 'PIN_LIMIT_REACHED' });
    // Restored without its pin (RULE-080, the domain layer's job in API-039), it comes back.
    await sql`update public.thread set trashed_at = null, purge_at = null, pinned = false, pinned_at = null
              where id = ${ids[10]!}`;
    expect(await pinnedCount()).toBe(10);
    await sql`delete from public.thread where account_id = ${account}`;
  });

  it('TC-268 EC-084 two pins committed at the same moment from 9: exactly one succeeds (10 rounds)', async () => {
    for (let round = 0; round < 10; round++) {
      const ids = await newThreads(11);
      for (const id of ids.slice(0, 9)) await pin(id);
      // Both updates run before either transaction commits, so only the commit-time check can stop the second.
      let arrived = 0;
      let release!: () => void;
      const bothUpdated = new Promise<void>((resolve) => (release = resolve));
      const attempt = (id: string) =>
        sql.begin(async (tx) => {
          await tx`update public.thread set pinned = true, pinned_at = now() where id = ${id}`;
          arrived += 1;
          if (arrived === 2) release();
          await bothUpdated;
        });
      const results = await Promise.allSettled([attempt(ids[9]!), attempt(ids[10]!)]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
      expect(failed.reason).toMatchObject({ message: 'PIN_LIMIT_REACHED' });
      expect(await pinnedCount()).toBe(10);
      await sql`delete from public.thread where account_id = ${account}`;
    }
  });

  it('RULE-080 the partial index for pinned threads exists', async () => {
    const [row] = await sql<{ indexdef: string }[]>`
      select indexdef from pg_indexes where schemaname = 'public' and indexname = 'thread_pinned_idx'`;
    expect(row!.indexdef).toMatch(
      /\(account_id, pinned_at DESC\) WHERE \(pinned AND \(trashed_at IS NULL\)\)/,
    );
  });
});
