import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as sendMessage } from '@/app/api/v1/threads/[threadId]/messages/route';
import { POST as createThread } from '@/app/api/v1/threads/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { applyBuiltinAliases, BUILTIN_AGENTS } from '@/modules/agents';

import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/** ENH-015 (CR-016 §3.6): TC-322 data update, TC-323 each alias reaches its agent. US-007, RULE-005, RULE-006. */

let app: TestApp;
let cookie: string;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);

/** The aliases the built-ins had before CR-016 (the state of an existing staging account). */
const OLD_ALIASES: Record<string, string[]> = {
  'business-analyst': ['BA', 'Analyst', 'محلل_الأعمال', 'محلل'],
  'product-manager': ['PM', 'Product', 'مدير_المنتج', 'منتج'],
  legal: ['Legal', 'Compliance', 'قانوني', 'الامتثال'],
  ux: ['Design', 'UXR', 'تجربة_المستخدم', 'مصمم'],
  finance: ['Fin', 'CFO', 'مالي', 'مالية'],
  hr: ['People', 'الموارد_البشرية', 'موارد'],
  'tech-lead': ['Tech', 'TechLead', 'CTO', 'تقني', 'القائد_التقني'],
  coordinator: ['Coord', 'Assistant', 'منسق', 'مساعد'],
};

beforeAll(async () => {
  app = await createTestApp();
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  app.models.reset();
  await app.db.query(`delete from public.thread`);
  await app.db.query(`delete from public.agent where not is_builtin`);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from secure.secret`);
  await app.db.query(`delete from ops.model_list_cache`);
  await app.db.query(`delete from public.data_transfer_ack`);
});

async function aliasesBySlug(): Promise<Record<string, string[]>> {
  const rows = await app.db.query<{ slug: string; alias: string }>(
    `select a.slug, al.alias from public.agent a join public.agent_alias al on al.agent_id = a.id
     where a.is_builtin and al.kind = 'alias' order by a.slug, al.alias`,
  );
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[r.slug] ??= []).push(r.alias);
  return out;
}

/** Puts the built-ins back to the pre-CR-016 aliases, like an account seeded before this change. */
async function restoreOldAliases(): Promise<void> {
  await app.db.query(`delete from public.agent_alias where kind = 'alias' and agent_id in
    (select id from public.agent where is_builtin)`);
  for (const [slug, aliases] of Object.entries(OLD_ALIASES)) {
    for (const alias of aliases) {
      await app.db.query(
        `insert into public.agent_alias (account_id, agent_id, alias, kind)
         select account_id, id, $2, 'alias' from public.agent where slug = $1`,
        [slug, alias],
      );
    }
  }
}

function expected(slug: string): string[] {
  return [...BUILTIN_AGENTS.find((b) => b.slug === slug)!.aliases].sort();
}

describe('ENH-015 TC-322 built-in aliases and the repeatable data update (EC-109)', () => {
  it('ENH-015 TC-322 a new account is seeded with exactly the aliases of CR-016 §3.6', async () => {
    const stored = await aliasesBySlug();
    for (const b of BUILTIN_AGENTS) expect(stored[b.slug]?.slice().sort()).toEqual(expected(b.slug));
  });

  it('ENH-015 TC-322 the update moves old rows to the new table, and a second run changes nothing', async () => {
    await restoreOldAliases();
    expect((await aliasesBySlug()).finance).toContain('CFO');

    const first = await app.db.transaction((tx) => applyBuiltinAliases(tx, app.owner.accountId));
    expect(first.skipped).toEqual([]);
    expect(first.agents.filter((a) => a.changed).map((a) => a.slug)).toEqual(
      expect.arrayContaining(['legal', 'ux', 'finance', 'hr', 'tech-lead', 'coordinator']),
    );
    expect(first.agents.find((a) => a.slug === 'business-analyst')?.changed).toBe(false);
    const stored = await aliasesBySlug();
    for (const b of BUILTIN_AGENTS) expect(stored[b.slug]?.slice().sort()).toEqual(expected(b.slug));
    expect(Object.values(stored).flat()).not.toEqual(expect.arrayContaining(['CFO']));

    const second = await app.db.transaction((tx) => applyBuiltinAliases(tx, app.owner.accountId));
    expect(second.agents.every((a) => !a.changed)).toBe(true);
    expect(second.skipped).toEqual([]);
    expect(await aliasesBySlug()).toEqual(stored);
  });

  it('ENH-015 TC-322 EC-109 an alias a custom agent already uses is skipped and reported, not taken', async () => {
    await restoreOldAliases();
    await app.db.query(
      `with a as (insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar)
                  values ($1, 'ops', 'Operations', 'العمليات', 'r', 'r') returning id)
       insert into public.agent_alias (account_id, agent_id, alias, kind)
       select $1, id, 'Planner', 'alias' from a`,
      [app.owner.accountId],
    );
    const result = await app.db.transaction((tx) => applyBuiltinAliases(tx, app.owner.accountId));
    expect(result.skipped).toEqual([{ slug: 'coordinator', alias: 'Planner', heldBy: 'Operations' }]);
    const stored = await aliasesBySlug();
    expect(stored.coordinator).toEqual(['Coord', 'منسق']);
    const [holder] = await app.db.query<{ name_en: string }>(
      `select a.name_en from public.agent_alias al join public.agent a on a.id = al.agent_id where al.alias = 'Planner'`,
    );
    expect(holder?.name_en).toBe('Operations');

    const again = await app.db.transaction((tx) => applyBuiltinAliases(tx, app.owner.accountId));
    expect(again.agents.every((a) => !a.changed)).toBe(true);
    expect((await aliasesBySlug()).coordinator).toEqual(['Coord', 'منسق']);
  });
});

describe('ENH-015 TC-323 each alias reaches its agent (RULE-005, RULE-006)', () => {
  async function addConnection(): Promise<void> {
    const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-primary-a9F2');
    const [row] = await app.db.query<{ id: string }>(
      `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
       values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now()) returning id`,
      [app.owner.accountId, secretId],
    );
    await app.db.query(
      `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at) values ($1, $2, $3::jsonb, now())`,
      [
        row!.id,
        app.owner.accountId,
        { items: ['fast-model-1'].map((id) => ({ id, name: id, contextWindow: null, supportsTools: null })) },
      ],
    );
    await app.db.query(
      `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 1)
       on conflict do nothing`,
      [app.owner.accountId],
    );
  }

  async function mention(text: string): Promise<{ status: number; body: Record<string, unknown> }> {
    const t = await call(
      createThread,
      apiRequest('POST', '/threads', { cookie, body: {}, headers: { 'idempotency-key': randomUUID() } }),
    );
    const { id } = (await t.json()) as { id: string };
    const res = await call(
      sendMessage,
      apiRequest('POST', `/threads/${id}/messages`, {
        cookie,
        body: { content: text },
        headers: { 'idempotency-key': randomUUID(), 'accept-language': 'en' },
      }),
      { threadId: id },
    );
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  }

  it('ENH-015 TC-323 every alias (lower and upper case, Arabic and English) answers with its agent', async () => {
    await addConnection();
    for (const b of BUILTIN_AGENTS) {
      for (const text of [
        b.aliases.map((a) => `@${a.toLowerCase()}`).join(' '),
        b.aliases.map((a) => `@${a.toUpperCase()}`).join(' '),
      ]) {
        await app.db.query(`delete from ops.rate_limit_bucket`);
        const { status, body } = await mention(`${text} hello`);
        expect(status, text).toBe(202);
        expect((body.addressees as { name: string }[]).map((x) => x.name)).toEqual([b.nameEn]);
      }
    }
    await app.settle();
  });

  it('ENH-015 TC-323 a removed alias answers "Agent not found" with at most 3 suggestions and no AI call', async () => {
    await addConnection();
    for (const old of ['CFO', 'CTO', 'TechLead']) {
      await app.db.query(`delete from ops.rate_limit_bucket`);
      const { status, body } = await mention(`@${old} what now?`);
      expect(status).toBe(422);
      expect(body.code).toBe('NO_VALID_ADDRESSEE');
      const notices = body.notices as { code: string; mention: string; suggestions: unknown[] }[];
      expect(notices[0]).toMatchObject({ code: 'AGENT_NOT_FOUND', mention: old });
      expect(notices[0]!.suggestions.length).toBeLessThanOrEqual(3);
    }
    expect(app.models.calls).toHaveLength(0);
  });
});
