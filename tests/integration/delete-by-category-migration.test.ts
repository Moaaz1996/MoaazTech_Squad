import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DELETE_CATEGORIES } from '@/modules/privacy';

import {
  MIGRATIONS_DIR,
  migrationFiles,
  seedLegacyAccount,
  type SeededAccount,
  WAVE_C_FIRST,
} from './support/db';

/**
 * CR-017 B4 migration 20261218000000_delete_by_category.sql (data-model.md §2.10; RULE-093, SEC-002) applied on top
 * of a database that already holds a full deletion, as on staging after B3b. The old receipt gets all 13
 * categories; the new columns only take values that fit; the SEC-002 refusal applies only to the categories of an
 * open deletion; policies and grants are unchanged.
 */
const B4 = '20261218000000_delete_by_category.sql';

let db: PGlite;
let a: SeededAccount;
const before: Record<string, unknown[]> = {};

const policies = () =>
  db.query(
    `select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies
     order by schemaname, tablename, policyname`,
  );
const tableGrants = () =>
  db.query(
    `select table_schema, table_name, grantee, privilege_type from information_schema.role_table_grants
     where grantee in ('anon', 'authenticated', 'msq_realtime')
     order by table_schema, table_name, grantee, privilege_type`,
  );

const receipt = (categories: unknown, sweep: unknown = null, completed = true) =>
  db.query(
    `insert into public.deletion_request (account_id, categories, sweep_prefixes, completed_at)
     values ($1, $2, coalesce($3::text[], '{}'), case when $4 then now() end)`,
    [a.accountId, categories, sweep, completed],
  );

beforeAll(async () => {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  const files = migrationFiles();
  expect(files).toContain(B4);
  expect(files.indexOf(B4)).toBe(files.indexOf('20261217000000_password_save_check.sql') + 1);
  for (const file of files.filter((f) => f < B4)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  a = await seedLegacyAccount(db, 'Account A', 'owner-a@example.test');
  await db.query(
    `insert into public.deletion_request (account_id, requested_at, completed_at) values ($1, now(), now())`,
    [a.accountId],
  );
  before.policies = (await policies()).rows;
  before.grants = (await tableGrants()).rows;
  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, B4), 'utf8'));
  for (const file of files.filter((f) => f > B4 && f < WAVE_C_FIRST)) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
});
afterAll(async () => {
  await db.close();
});

describe('CR-017 B4 migration (RULE-093)', () => {
  it('TC-363 RULE-093 an earlier receipt was a full deletion: all 13 categories; policies and grants unchanged', async () => {
    const rows = await db.query<{ categories: string[]; sweep_prefixes: string[] }>(
      `select categories, sweep_prefixes from public.deletion_request`,
    );
    expect(rows.rows).toEqual([{ categories: [...DELETE_CATEGORIES], sweep_prefixes: [] }]);
    expect((await policies()).rows).toEqual(before.policies);
    expect((await tableGrants()).rows).toEqual(before.grants);
  });

  it('TC-363 EC-146 categories: at least one, only the 13 keys, none repeated; prefixes only under the five storage prefixes', async () => {
    const id = a.accountId;
    await receipt(['chats']);
    await receipt([...DELETE_CATEGORIES]);
    await receipt(['exports'], [`exports/${id}/9a3f.zip`, `documents/${id}/d1`, `meeting-audio/${id}/m1/`]);
    const refused: [unknown, unknown][] = [
      [[], null],
      [null, null],
      [['chats', 'chats'], null],
      [['everything'], null],
      [['Chats'], null],
      [['chats'], ['secrets/x/y']],
      [['chats'], [`documents/${id}`]], // the whole account prefix is never stored as one item's prefix
      [['chats'], [`documents/${id}/`]],
      [['chats'], [`documents/${'0'.repeat(8)}-0000-0000-0000-${'0'.repeat(12)}/d1`]], // another account
      [['chats'], [`documents/${id}/%2e%2e/x`]],
    ];
    for (const [categories, sweep] of refused) {
      await expect(receipt(categories, sweep), JSON.stringify(categories)).rejects.toThrow(
        /check constraint|violates|null value/,
      );
    }
  });

  it('SEC-002 TD-050 RULE-093 while deleting, inserts are refused only into the categories of the open deletion', async () => {
    const id = a.accountId;
    const insertNotification = () =>
      db.query(`insert into public.notification (account_id, type, title) values ($1, 'system_alert', 'x')`, [
        id,
      ]);
    const insertUsage = () =>
      db.query(
        `insert into public.ai_usage (account_id, job_kind, model_id, tokens_in, tokens_out, cost_micros_usd, usage_month)
         values ($1, 'chat_reply', 'm', 1, 1, 1, '2026-12-01')`,
        [id],
      );
    await db.query(`delete from public.deletion_request where completed_at is null`);
    await db.query(`update public.account set status = 'deleting' where id = $1`, [id]);
    // Only "Notifications" is being removed: a notification is refused, a usage record is not.
    await receipt(['notifications'], null, false);
    await expect(insertNotification()).rejects.toThrow(/ACCOUNT_DELETING/);
    await expect(insertUsage()).resolves.toBeDefined();
    // Everything being removed (the SEC-002 case): both refused.
    await receipt([...DELETE_CATEGORIES], null, false);
    await expect(insertUsage()).rejects.toThrow(/ACCOUNT_DELETING/);
    for (const table of ['daily_report', 'proposal', 'budget_alert']) {
      const [trigger] = (
        await db.query<{ args: string }>(
          `select encode(t.tgargs, 'escape') as args from pg_trigger t join pg_class c on c.oid = t.tgrelid
           where c.relname = $1 and t.tgname like '%not_while_deleting'`,
          [table],
        )
      ).rows;
      expect(trigger?.args.length).toBeGreaterThan(0);
    }
    // Active again (job done or gave up, TD-047): nothing is refused, even with an incomplete receipt.
    await db.query(`update public.account set status = 'active' where id = $1`, [id]);
    await expect(insertNotification()).resolves.toBeDefined();
    await expect(insertUsage()).resolves.toBeDefined();
  });

  it('SEC-045 TD-075 RULE-093 notes, tasks, reminders, chats, knowledge items and tracking tasks refuse a late insert only while their category is being removed', async () => {
    const id = a.accountId;
    const [agent] = (
      await db.query<{ id: string }>(
        `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar)
         values ($1, 'late-agent', 'Late', 'Late', 'r', 'r') returning id`,
        [id],
      )
    ).rows;
    const inserts: Record<string, [string, () => Promise<unknown>]> = {
      note: [
        'notes_tasks',
        () => db.query(`insert into public.note (account_id, body) values ($1, 'late')`, [id]),
      ],
      task: [
        'notes_tasks',
        () => db.query(`insert into public.task (account_id, title) values ($1, 'late')`, [id]),
      ],
      reminder: [
        'reminders',
        () =>
          db.query(
            `insert into public.reminder (account_id, text, due_at, time_zone) values ($1, 'late', now() + interval '1 day', 'UTC')`,
            [id],
          ),
      ],
      thread: ['chats', () => db.query(`insert into public.thread (account_id) values ($1)`, [id])],
      kb_item: [
        'knowledge',
        () =>
          db.query(
            `insert into public.kb_item (account_id, title, body, scope, source_type, content_hash)
             values ($1, 'late', 'late', 'shared', 'manual', md5(random()::text))`,
            [id],
          ),
      ],
      scheduled_task: [
        'reports_tracking',
        () =>
          db.query(
            `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time)
             values ($1, $2, 'late', 'daily', '08:00')`,
            [id, agent!.id],
          ),
      ],
    };
    await db.query(`delete from public.deletion_request where completed_at is null`);
    await db.query(`update public.account set status = 'deleting' where id = $1`, [id]);
    await db.query(`select set_config('msq.kb_owner_action', 'on', false)`); // RULE-016: as the knowledge service does
    for (const [table, [category, insert]] of Object.entries(inserts)) {
      await db.query(`delete from public.deletion_request where completed_at is null`);
      await receipt([category], null, false);
      await expect(insert(), table).rejects.toThrow(/ACCOUNT_DELETING/);
      // Another category being removed: this table's insert is accepted.
      await db.query(`delete from public.deletion_request where completed_at is null`);
      await receipt([category === 'chats' ? 'exports' : 'chats'], null, false);
      await expect(insert(), table).resolves.toBeDefined();
    }
    await db.query(`select set_config('msq.kb_owner_action', '', false)`);
    await db.query(`delete from public.deletion_request where completed_at is null`);
    await db.query(`update public.account set status = 'active' where id = $1`, [id]);
  });
});
