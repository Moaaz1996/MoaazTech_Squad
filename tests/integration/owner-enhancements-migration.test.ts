import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  asUser,
  MIGRATIONS_DIR,
  migrationFiles,
  seedLegacyAccount,
  type SeededAccount,
  WAVE_C_FIRST,
} from './support/db';

/**
 * CR-012 migration 20261207000000_owner_enhancements.sql (data-model.md §2.8) applied on top of a database that
 * already holds data, as on staging: the pin backfill (RULE-080: the Trash removes a pin; a kept pin gets
 * `pinned_at`), the new columns start empty, and RLS covers them like the rest of their table (ADR-016).
 * The constraints and the pin limit under concurrency are proven on a real Postgres in
 * tests/supabase/owner-enhancements.test.ts.
 */
const CR012 = '20261207000000_owner_enhancements.sql';

let db: PGlite;
let a: SeededAccount;
let b: SeededAccount;
const threads: Record<string, string> = {};

async function thread(accountId: string, pinned: boolean, trashed: boolean): Promise<string> {
  const res = await db.query<{ id: string }>(
    `insert into public.thread (account_id, title, pinned, trashed_at, purge_at, updated_at)
     values ($1, 'Before CR-012', $2, case when $3 then now() end, case when $3 then now() + interval '30 days' end,
             '2026-12-01T10:00:00Z')
     returning id`,
    [accountId, pinned, trashed],
  );
  return res.rows[0]!.id;
}

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  const files = migrationFiles();
  expect(files).toContain(CR012);
  for (const file of files.filter((f) => f < CR012)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  a = await seedLegacyAccount(db, 'Account A', 'owner-a@example.test');
  b = await seedLegacyAccount(db, 'Account B', 'owner-b@example.test');
  threads.pinnedLive = await thread(a.accountId, true, false);
  threads.pinnedTrashed = await thread(a.accountId, true, true);
  threads.plain = await thread(a.accountId, false, false);
  for (const file of files.filter((f) => f >= CR012 && f < WAVE_C_FIRST)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
}, 60_000);

afterAll(async () => {
  await db.close();
});

describe('CR-012 migration on existing data', () => {
  it('RULE-080 backfill: a kept pin gets pinned_at = updated_at; a pin in the Trash is removed', async () => {
    const res = await db.query<{ id: string; pinned: boolean; pinned_at: Date | null }>(
      `select id, pinned, pinned_at from public.thread where account_id = $1`,
      [a.accountId],
    );
    const byId = new Map(res.rows.map((r) => [r.id, r]));
    expect(byId.get(threads.pinnedLive!)).toMatchObject({ pinned: true });
    expect(byId.get(threads.pinnedLive!)!.pinned_at?.toISOString()).toBe('2026-12-01T10:00:00.000Z');
    expect(byId.get(threads.pinnedTrashed!)).toMatchObject({ pinned: false, pinned_at: null });
    expect(byId.get(threads.plain!)).toMatchObject({ pinned: false, pinned_at: null });
  });

  it('FR-102 FR-103 the new columns start empty (no name, automatic colours)', async () => {
    const users = await db.query<{ display_name: string | null }>(`select display_name from public.app_user`);
    expect(users.rows.every((r) => r.display_name === null)).toBe(true);
    await db.query(
      `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar) values ($1, 'agent-x', 'X', 'س', 'R', 'د')`,
      [a.accountId],
    );
    const agents = await db.query<{ colour: string | null }>(`select colour from public.agent`);
    expect(agents.rows.every((r) => r.colour === null)).toBe(true);
  });

  it('ADR-016 RLS: an owner reads and sets only their own display name and agent colours', async () => {
    await asUser(db, a.userId, (tx) =>
      tx.query(`update public.app_user set display_name = 'Owner A' where id = $1`, [a.userId]),
    );
    const otherUpdate = await asUser(db, a.userId, (tx) =>
      tx.query(`update public.app_user set display_name = 'Hijack' where id = $1`, [b.userId]),
    );
    expect(otherUpdate.affectedRows ?? 0).toBe(0);
    const seen = await asUser(db, a.userId, (tx) =>
      tx.query<{ id: string; display_name: string | null }>(`select id, display_name from public.app_user`),
    );
    expect(seen.rows).toEqual([{ id: a.userId, display_name: 'Owner A' }]);
    const other = await db.query<{ display_name: string | null }>(
      `select display_name from public.app_user where id = $1`,
      [b.userId],
    );
    expect(other.rows[0]!.display_name).toBeNull();
    const agentOfB = await db.query<{ id: string }>(
      `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar) values ($1, 'agent-y', 'Y', 'ص', 'R', 'د') returning id`,
      [b.accountId],
    );
    const colourUpdate = await asUser(db, a.userId, (tx) =>
      tx.query(`update public.agent set colour = 'lime' where id = $1`, [agentOfB.rows[0]!.id]),
    );
    expect(colourUpdate.affectedRows ?? 0).toBe(0);
  });

  it('TC-268 RULE-080 the pin limit trigger and the pinned_at check exist', async () => {
    const res = await db.query<{ tgname: string; deferrable: boolean }>(
      `select tgname, tgdeferrable as deferrable from pg_trigger where tgname = 'thread_pinned_limit'`,
    );
    expect(res.rows).toEqual([{ tgname: 'thread_pinned_limit', deferrable: true }]);
    await expect(
      db.query(`update public.thread set pinned = true where id = $1`, [threads.plain!]),
    ).rejects.toThrow(/thread_pinned_at_matches/);
  });
});
