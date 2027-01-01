import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DELETE_CATEGORIES } from '@/lib/delete-categories';

import { accountAgentId, addRestrictedAgent } from '../support/catalogue';
import {
  asMember,
  asUser,
  createMigratedDb,
  migrationFiles,
  seedAccount,
  setPlanLimits,
  type SeededAccount,
} from './support/db';

/**
 * Applies every migration in supabase/migrations to an in-memory Postgres and checks that the schema
 * enforces the business rules listed in data-model.md §3, plus account isolation through RLS (ADR-016).
 */

let db: PGlite;
let a: SeededAccount;
let b: SeededAccount;

beforeAll(async () => {
  db = await createMigratedDb();
  a = await seedAccount(db, 'Account A', 'owner-a@example.test');
  b = await seedAccount(db, 'Account B', 'owner-b@example.test');
  // CR-020 C1: rows private to a member take `owner_user_id default app.current_user_id()`. The business-rule
  // checks below insert as the superuser, so this test connection (only) carries a user for those defaults.
  await db.query(`select set_config('app.user_id', $1, false)`, [a.userId]);
}, 60_000);

afterAll(async () => {
  await db.close();
});

async function insertAgent(accountId: string, slug: string, chosen = true): Promise<string> {
  const unique = `${slug}-${randomUUID().slice(0, 8)}`;
  return (await addRestrictedAgent(db, accountId, { slug: unique, chosen })).id;
}

async function insertThread(accountId: string, ownerUserId = a.userId): Promise<string> {
  const res = await db.query<{ id: string }>(
    `insert into public.thread (account_id, owner_user_id, title) values ($1, $2, 'Test thread') returning id`,
    [accountId, ownerUserId],
  );
  return res.rows[0]!.id;
}

describe('migrations', () => {
  it('are named with a sortable timestamp prefix', () => {
    const files = migrationFiles();
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
  });

  it('create every table from data-model.md', async () => {
    const res = await db.query<{ name: string }>(
      `select table_schema || '.' || table_name as name from information_schema.tables
       where table_schema in ('public', 'ops', 'secure') and table_type = 'BASE TABLE'`,
    );
    const tables = new Set(res.rows.map((r) => r.name));
    const expected = [
      'public.account', 'public.app_user', 'public.owner_settings', 'public.ai_connection', 'secure.secret',
      'public.data_transfer_ack', 'public.agent', 'public.agent_alias', 'public.agent_instruction_version',
      'public.thread', 'public.chat_turn', 'public.message', 'public.message_citation', 'public.answer_rating',
      'public.document', 'public.message_document', 'public.document_chunk', 'public.kb_item',
      'public.kb_item_agent', 'public.proposal', 'public.daily_report', 'public.scheduled_task',
      'public.task_run', 'public.reported_item', 'public.reminder', 'public.task', 'public.note', 'public.calendar_link',
      'public.meeting', 'public.meeting_chunk', 'public.mom', 'public.notification',
      'public.notification_delivery', 'public.notification_preference', 'public.channel_link',
      'public.link_code', 'public.unlinked_contact', 'public.inbound_event', 'public.ai_usage',
      'public.budget_alert', 'public.activity_log', 'public.export_job', 'public.deletion_request',
      'ops.job', 'ops.idempotency_key', 'ops.rate_limit_bucket', 'ops.login_attempt', 'ops.user_session',
      'ops.auth_email_code', 'ops.model_price', 'ops.oauth_pkce_state',
      // CR-020 C1 (ADR-027, ADR-036 M2): who belongs to an account, and the account's limits.
      'public.membership', 'public.account_limit',
    ]; // prettier-ignore
    for (const t of expected) expect(tables, t).toContain(t);
  });

  it('ADR-016 every public business table has account_id, and every table has RLS enabled', async () => {
    const missingAccount = await db.query<{ table_name: string }>(
      `select t.table_name from information_schema.tables t
       where t.table_schema = 'public' and t.table_type = 'BASE TABLE'
         and t.table_name not in ('account', 'app_user', 'unlinked_contact', 'inbound_event')
         and not exists (select 1 from information_schema.columns c
                         where c.table_schema = 'public' and c.table_name = t.table_name and c.column_name = 'account_id')`,
    );
    expect(missingAccount.rows).toEqual([]);

    const noRls = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname in ('public', 'ops', 'secure') and not c.relrowsecurity`,
    );
    expect(noRls.rows).toEqual([]);
  });

  it('ADR-014 secure and ops tables have no grants for client roles', async () => {
    const res = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants
       where table_schema in ('secure', 'ops') and grantee in ('anon', 'authenticated')`,
    );
    expect(res.rows[0]!.n).toBe(0);
    const anon = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants
       where table_schema = 'public' and grantee = 'anon'`,
    );
    expect(anon.rows[0]!.n).toBe(0);
  });
});

describe('row-level security (CR-020 C1, ADR-022: role msq_app with a per-transaction account context)', () => {
  it('US-119 TC-444 RULE-118 a member sees only the rows of the account in the context', async () => {
    await insertThread(a.accountId, a.userId);
    await insertThread(b.accountId, b.userId);
    const rows = await asMember(db, a, (tx) =>
      tx.query<{ account_id: string }>('select account_id from public.thread'),
    );
    expect(rows.rows.length).toBeGreaterThan(0);
    expect(rows.rows.every((r) => r.account_id === a.accountId)).toBe(true);
    const accounts = await asMember(db, a, (tx) => tx.query<{ id: string }>('select id from public.account'));
    expect(accounts.rows).toEqual([{ id: a.accountId }]);
  });

  it("US-119 RULE-118 a member cannot write into another account's rows", async () => {
    await expect(
      asMember(db, a, (tx) =>
        tx.query(`insert into public.note (account_id, body) values ($1, 'x')`, [b.accountId]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it('US-119 EC-184 without an account context msq_app reads nothing and writes nothing', async () => {
    const rows = await db.transaction(async (tx) => {
      await tx.exec('set local role msq_app');
      return tx.query('select id from public.thread');
    });
    expect(rows.rows).toEqual([]);
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role msq_app');
        await tx.query(`insert into public.note (account_id, owner_user_id, body) values ($1, $2, 'x')`, [
          a.accountId,
          a.userId,
        ]);
      }),
    ).rejects.toThrow(/row-level security/);
  });

  it('US-119 EC-185 a context naming an account the person is not a member of opens nothing', async () => {
    const rows = await asMember(db, { accountId: b.accountId, userId: a.userId }, (tx) =>
      tx.query('select id from public.thread'),
    );
    expect(rows.rows).toEqual([]);
  });

  it('anon has no access to app tables', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.exec('set local role anon');
        await tx.query('select id from public.thread');
      }),
    ).rejects.toThrow(/permission denied/);
  });

  it('SEC-075 the Data API role (authenticated) has no privilege on any app table, not even with aal2', async () => {
    for (const sql of [
      'select id from public.thread',
      'select id from secure.secret',
      'select id from ops.job',
    ]) {
      await expect(
        asUser(db, a.userId, (tx) => tx.query(sql)),
        sql,
      ).rejects.toThrow(/permission denied/);
    }
    const grants = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.role_table_grants
       where table_schema in ('public', 'ops', 'secure', 'identity', 'platform')
         and grantee in ('anon', 'authenticated')`,
    );
    expect(grants.rows[0]!.n).toBe(0);
  });

  it('SEC-001 every public table with row-level security keeps the aal2 policy for the authenticated role', async () => {
    const missing = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname = 'public' and c.relrowsecurity
         and not exists (select 1 from pg_policy p where p.polrelid = c.oid and not p.polpermissive
                         and p.polname = c.relname || '_require_aal2')`,
    );
    expect(missing.rows).toEqual([]);
  });

  it('TD-050 RULE-062 while an account is being deleted, account-only rows a running job could leave are refused', async () => {
    const d = await seedAccount(db, 'Account D', 'owner-d@example.test');
    await db.query(`update public.account set status = 'deleting' where id = $1`, [d.accountId]);
    // CR-017 B4 (DEV-184): the refusal applies to the categories of the open deletion; this one removes all 13.
    await db.query(`insert into public.deletion_request (account_id, categories) values ($1, $2::text[])`, [
      d.accountId,
      [...DELETE_CATEGORIES],
    ]);
    const writes = [
      `insert into public.notification (account_id, owner_user_id, type, title, body) values ($1, $2, 'system_alert', 't', 'b')`,
      `insert into public.ai_usage (account_id, job_kind, model_id, usage_month) values ($1, 'chat', 'm', date '2026-11-01')`,
      `insert into ops.web_search_usage (account_id, usage_month, provider, lookups, failures) values ($1, date '2026-11-01', 'tavily', 1, 0)`,
    ];
    const params = (sql: string) => (sql.includes('$2') ? [d.accountId, d.userId] : [d.accountId]);
    for (const sql of writes)
      await expect(
        asMember(db, d, (tx) => tx.query(sql, params(sql))),
        sql,
      ).rejects.toThrow(/ACCOUNT_DELETING/);
    // Once the account is active again, the same writes work (as the member, under RLS).
    await db.query(`update public.account set status = 'active' where id = $1`, [d.accountId]);
    for (const sql of writes) await asMember(db, d, (tx) => tx.query(sql, params(sql)));
  });

  it('US-119 RULE-062 an account outside the active state accepts no writes (restrictive account_writable)', async () => {
    const c = await seedAccount(db, 'Account C', 'owner-c@example.test');
    await db.query(`update public.account set state = 'read_only' where id = $1`, [c.accountId]);
    await expect(
      asMember(db, c, (tx) =>
        tx.query(`insert into public.note (account_id, body) values ($1, 'x')`, [c.accountId]),
      ),
    ).rejects.toThrow(/row-level security/);
    // Reading still works in a read-only account.
    const seen = await asMember(db, c, (tx) => tx.query('select account_id from public.owner_settings'));
    expect(seen.rows.length).toBe(1);
    await db.query(`update public.account set state = 'active' where id = $1`, [c.accountId]);
  });
});

describe('business rules enforced by the database (data-model.md §3)', () => {
  it('RULE-006 names and aliases are unique per account after Arabic/English normalisation', async () => {
    const agentId = await insertAgent(a.accountId, 'alias-test');
    await db.query(
      `insert into public.agent_alias (account_id, agent_id, alias, kind) values ($1, $2, 'المحامي أحمد', 'alias')`,
      [a.accountId, agentId],
    );
    // Hamza on alef, diacritics and tatweel are folded, so this is the same alias.
    await expect(
      db.query(
        `insert into public.agent_alias (account_id, agent_id, alias, kind) values ($1, $2, 'المحامـي احْمد', 'alias')`,
        [a.accountId, agentId],
      ),
    ).rejects.toThrow(/agent_alias_norm_uk/);

    await db.query(
      `insert into public.agent_alias (account_id, agent_id, alias, kind) values ($1, $2, 'Café Expert', 'alias')`,
      [a.accountId, agentId],
    );
    await expect(
      db.query(
        `insert into public.agent_alias (account_id, agent_id, alias, kind) values ($1, $2, '  cafe   EXPERT ', 'alias')`,
        [a.accountId, agentId],
      ),
    ).rejects.toThrow(/agent_alias_norm_uk/);

    // Another account may use the same alias.
    const otherAgent = await insertAgent(b.accountId, 'alias-test');
    await db.query(
      `insert into public.agent_alias (account_id, agent_id, alias, kind) values ($1, $2, 'Café Expert', 'alias')`,
      [b.accountId, otherAgent],
    );
  });

  it('RULE-006 normalise function folds Arabic letter variants', async () => {
    const res = await db.query<{ n: string }>(`select app.normalize_alias('إدارة   مكتبى') as n`);
    expect(res.rows[0]!.n).toBe('اداره مكتبي');
  });

  it('ADR-016 a child row cannot point at another account (composite foreign key)', async () => {
    const agentOfB = await insertAgent(b.accountId, 'cross-account');
    await expect(
      db.query(
        `insert into public.agent_alias (account_id, agent_id, alias, kind) values ($1, $2, 'cross', 'alias')`,
        [a.accountId, agentOfB],
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it('RULE-067 RULE-148 a chosen Coordinator stays on, one that is not chosen is off, and it is unique per account', async () => {
    const acc = await seedAccount(db, 'Coord', 'coord@example.test');
    const second = await insertAgent(acc.accountId, 'coordinator-2');
    await expect(
      db.query(`update public.agent set is_coordinator = true where id = $1`, [second]),
    ).rejects.toThrow(/agent_one_coordinator_uk/);
    await expect(
      db.query(`update public.agent set enabled = false where account_id = $1 and is_coordinator`, [
        acc.accountId,
      ]),
    ).rejects.toThrow(/agent_coordinator_enabled/);
    await db.query(
      `update public.agent set enabled = false, chosen_at = null where account_id = $1 and is_coordinator`,
      [acc.accountId],
    );
  });

  it('RULE-146 RULE-132 at most as many chosen agents per account as its plan allows', async () => {
    const acc = await seedAccount(db, 'Limit', 'limit@example.test');
    await setPlanLimits(db, acc.accountId, { agents: 10 }); // the 8 agents of the platform and two more
    for (let i = 0; i < 2; i += 1) await insertAgent(acc.accountId, `agent-${i}`);
    await expect(insertAgent(acc.accountId, 'agent-2')).rejects.toThrow(/AGENT_LIMIT_REACHED/);
    // One that the account can choose but has not chosen takes no place.
    await insertAgent(acc.accountId, 'agent-3', false);
    // Switched off, a chosen agent keeps its place.
    await db.query(`update public.agent set enabled = false where account_id = $1 and slug = 'ux'`, [
      acc.accountId,
    ]);
    await expect(insertAgent(acc.accountId, 'agent-4')).rejects.toThrow(/AGENT_LIMIT_REACHED/);
  });

  it('RULE-067 built-in agents cannot be deleted, but deleting the account removes them (RULE-062)', async () => {
    const acc = await seedAccount(db, 'Builtin', 'builtin@example.test');
    const id = await accountAgentId(db, acc.accountId, 'legal');
    await expect(db.query('delete from public.agent where id = $1', [id])).rejects.toThrow(
      /BUILTIN_AGENT_NOT_DELETABLE/,
    );
    await db.query('delete from public.account where id = $1', [acc.accountId]);
    const left = await db.query('select id from public.agent where id = $1', [id]);
    expect(left.rows).toEqual([]);
  });

  it('RULE-047 instructions are at most 8,000 characters and a published text does not change', async () => {
    const [agent] = (
      await db.query<{ id: string }>(`select id from platform.catalogue_agent where slug = 'ux'`)
    ).rows;
    const draft = (text: string) =>
      db.query(
        `insert into platform.catalogue_agent_version (catalogue_agent_id, version, name_en, name_ar, role_en, role_ar, instructions)
         values ($1, 2, 'UX', 'UX', 'r', 'r', $2)`,
        [agent!.id, text],
      );
    await expect(draft('x'.repeat(8001))).rejects.toThrow(/check constraint/);
    await draft('x'.repeat(8000));
    await expect(draft('second open draft')).rejects.toThrow(/duplicate key/);
    await expect(
      db.query(
        `update platform.catalogue_agent_version set instructions = 'changed' where catalogue_agent_id = $1 and version = 1`,
        [agent!.id],
      ),
    ).rejects.toThrow(/CONFLICT/);
  });

  it('RULE-009 owner messages are 1 to 20,000 characters', async () => {
    const threadId = await insertThread(a.accountId);
    const insert = (content: string) =>
      db.query(
        `insert into public.message (account_id, thread_id, author_type, content) values ($1, $2, 'owner', $3)`,
        [a.accountId, threadId, content],
      );
    await expect(insert('')).rejects.toThrow(/message_owner_length/);
    await expect(insert('a'.repeat(20001))).rejects.toThrow(/message_owner_length/);
    await insert('a'.repeat(20000));
  });

  it('RULE-004 rounds are between 1 and 3', async () => {
    const threadId = await insertThread(a.accountId);
    const agentId = await insertAgent(a.accountId, 'rounds');
    await expect(
      db.query(
        `insert into public.chat_turn (account_id, thread_id, addressees, current_round) values ($1, $2, $3, 4)`,
        [a.accountId, threadId, [agentId]],
      ),
    ).rejects.toThrow(/check constraint/);
  });

  it('RULE-008 / RULE-064 trashed items are purged 30 days later', async () => {
    const res = await db.query<{ days: number }>(
      `insert into public.note (account_id, body, trashed_at) values ($1, 'n', '2026-01-01T00:00:00Z')
       returning extract(epoch from (purge_at - trashed_at)) / 86400 as days`,
      [a.accountId],
    );
    expect(Number(res.rows[0]!.days)).toBe(30);
    const restored = await db.query<{ purge_at: string | null }>(
      `update public.note set trashed_at = null where account_id = $1 returning purge_at`,
      [a.accountId],
    );
    expect(restored.rows.every((r) => r.purge_at === null)).toBe(true);
  });

  it('RULE-011 file size, type and duplicate checks', async () => {
    const insert = (sha: string, mime: string, size: number) =>
      db.query(
        `insert into public.document (account_id, sha256, filename, mime_type, size_bytes, storage_key, purpose)
         values ($1, $2, 'f', $3, $4, 'k', 'knowledge')`,
        [a.accountId, sha, mime, size],
      );
    const sha = 'a'.repeat(64);
    await expect(insert(sha, 'application/pdf', 26214401)).rejects.toThrow(/check constraint/);
    await expect(insert(sha, 'application/zip', 10)).rejects.toThrow(/check constraint/);
    await insert(sha, 'application/pdf', 26214400);
    // CR-009 (RULE-011, EC-067): identical knowledge files once per account.
    await expect(insert(sha, 'application/pdf', 10)).rejects.toThrow(/document_knowledge_sha256_uk/);
  });

  it('RULE-017 a KB item scoped to agents needs at least one agent', async () => {
    await expect(
      db.transaction(async (tx) => {
        await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`); // RULE-016 owner action
        await tx.query(
          `insert into public.kb_item (account_id, body, scope, source_type, content_hash)
           values ($1, 'b', 'agents', 'manual', 'h1')`,
          [a.accountId],
        );
      }),
    ).rejects.toThrow(/KB_SCOPE_REQUIRES_AGENTS/);

    const agentId = await insertAgent(a.accountId, 'kb-scope');
    await db.transaction(async (tx) => {
      await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`); // RULE-016 owner action
      const item = await tx.query<{ id: string }>(
        `insert into public.kb_item (account_id, body, scope, source_type, content_hash)
         values ($1, 'b', 'agents', 'manual', 'h2') returning id`,
        [a.accountId],
      );
      await tx.query(
        `insert into public.kb_item_agent (account_id, kb_item_id, agent_id) values ($1, $2, $3)`,
        [a.accountId, item.rows[0]!.id, agentId],
      );
    });
  });

  it('RULE-025 the first proposal decision wins', async () => {
    const p = await db.query<{ id: string }>(
      `insert into public.proposal (account_id, kind, origin, text) values ($1, 'kb_item', 'correction', 't') returning id`,
      [a.accountId],
    );
    const decide = () =>
      db.query(
        `update public.proposal set status = 'accepted', decided_at = now(), decided_via = 'web'
         where id = $1 and status = 'pending' returning id`,
        [p.rows[0]!.id],
      );
    expect((await decide()).rows).toHaveLength(1);
    expect((await decide()).rows).toHaveLength(0);
  });

  it('RULE-024 proposals expire 7 days after creation', async () => {
    const res = await db.query<{ days: number }>(
      `insert into public.proposal (account_id, kind, origin, text) values ($1, 'kb_item', 'upload', 't')
       returning extract(epoch from (expires_at - created_at)) / 86400 as days`,
      [a.accountId],
    );
    expect(Math.round(Number(res.rows[0]!.days))).toBe(7);
  });

  it('RULE-021 one scheduled daily report per local day; RULE-022 at most 10 proposals per report', async () => {
    const insertReport = (kind: string) =>
      db.query<{ id: string }>(
        `insert into public.daily_report (account_id, report_date, kind, covers_from, covers_to, content, language)
         values ($1, '2026-11-20', $2, now() - interval '1 day', now(), 'c', 'ar') returning id`,
        [a.accountId, kind],
      );
    const report = await insertReport('scheduled');
    await expect(insertReport('scheduled')).rejects.toThrow(/daily_report_one_scheduled_per_day/);
    await insertReport('on_demand');

    for (let n = 1; n <= 10; n += 1) {
      await db.query(
        `insert into public.proposal (account_id, kind, origin, daily_report_id, number, text)
         values ($1, 'kb_item', 'daily_report', $2, $3, 't')`,
        [a.accountId, report.rows[0]!.id, n],
      );
    }
    await expect(
      db.query(
        `insert into public.proposal (account_id, kind, origin, daily_report_id, number, text)
         values ($1, 'kb_item', 'daily_report', $2, 11, 't')`,
        [a.accountId, report.rows[0]!.id],
      ),
    ).rejects.toThrow(/REPORT_PROPOSAL_LIMIT/);
  });

  it('RULE-026 schedule shape, at most 20 active tasks and one run per task per day', async () => {
    const acc = await seedAccount(db, 'Tasks', 'tasks@example.test');
    await setPlanLimits(db, acc.accountId, { tasks: 20 });
    const agentId = await insertAgent(acc.accountId, 'tracker');
    const insertTask = (frequency: string, weekdays: number[], monthDay: number | null) =>
      db.query<{ id: string }>(
        `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time, weekdays, month_day)
         values ($1, $2, 'topic', $3, '09:00', $4, $5) returning id`,
        [acc.accountId, agentId, frequency, weekdays, monthDay],
      );
    await expect(insertTask('weekly', [], null)).rejects.toThrow(/scheduled_task_weekly/);
    await expect(insertTask('monthly', [], null)).rejects.toThrow(/scheduled_task_monthly/);
    await expect(insertTask('monthly', [], 29)).rejects.toThrow(/check constraint/);

    const first = await insertTask('daily', [], null);
    for (let i = 1; i < 20; i += 1) await insertTask('daily', [], null);
    await expect(insertTask('daily', [], null)).rejects.toThrow(/TASK_LIMIT_REACHED/);

    const run = () =>
      db.query(
        `insert into public.task_run (account_id, scheduled_task_id, local_date, scheduled_for)
         values ($1, $2, '2026-11-21', now())`,
        [acc.accountId, first.rows[0]!.id],
      );
    await run();
    await expect(run()).rejects.toThrow(/task_run_once_per_day/);
  });

  it('RULE-030 reminder advance notices are 15, 60 or 1440 minutes', async () => {
    const insert = (notices: number[]) =>
      db.query(
        `insert into public.reminder (account_id, text, due_at, time_zone, advance_notices)
         values ($1, 'r', now() + interval '1 day', 'Asia/Riyadh', $2)`,
        [a.accountId, notices],
      );
    await insert([15, 1440]);
    await expect(insert([30])).rejects.toThrow(/check constraint/);
  });

  it('RULE-033 / RULE-034 / RULE-036 meeting consent, 3-hour cap, chunk limits and audio expiry', async () => {
    await expect(
      db.query(`insert into public.meeting (account_id, source) values ($1, 'recorded')`, [a.accountId]),
    ).rejects.toThrow(/not-null|null value/);
    await expect(
      db.query(
        `insert into public.meeting (account_id, source, consent_confirmed_at, duration_seconds)
         values ($1, 'recorded', now(), 10801)`,
        [a.accountId],
      ),
    ).rejects.toThrow(/check constraint/);

    const m = await db.query<{ id: string }>(
      `insert into public.meeting (account_id, source, consent_confirmed_at) values ($1, 'recorded', now()) returning id`,
      [a.accountId],
    );
    const meetingId = m.rows[0]!.id;
    await expect(
      db.query(`insert into public.meeting_chunk (account_id, meeting_id, seq) values ($1, $2, 36)`, [
        a.accountId,
        meetingId,
      ]),
    ).rejects.toThrow(/check constraint/);

    const t = await db.query<{ days: number }>(
      `update public.meeting set transcribed_at = '2026-11-01T00:00:00Z' where id = $1
       returning extract(epoch from (audio_delete_after - transcribed_at)) / 86400 as days`,
      [meetingId],
    );
    expect(Number(t.rows[0]!.days)).toBe(30);
    const kept = await db.query<{ audio_delete_after: string | null }>(
      `update public.meeting set keep_audio = true where id = $1 returning audio_delete_after`,
      [meetingId],
    );
    expect(kept.rows[0]!.audio_delete_after).toBeNull();
  });

  it('RULE-037 tasks default to medium priority and to-do status', async () => {
    const res = await db.query<{ priority: string; status: string }>(
      `insert into public.task (account_id, title) values ($1, 't') returning priority, status`,
      [a.accountId],
    );
    expect(res.rows[0]).toEqual({ priority: 'medium', status: 'todo' });
  });

  it('RULE-038 in-app notifications cannot be switched off', async () => {
    await expect(
      db.query(
        `insert into public.notification_preference (account_id, type, channel, enabled) values ($1, 'reminder', 'in_app', false)`,
        [a.accountId],
      ),
    ).rejects.toThrow(/notification_preference_in_app_on/);
  });

  it('RULE-044 a delivery is attempted at most 4 times, once per channel', async () => {
    const n = await db.query<{ id: string }>(
      `insert into public.notification (account_id, type, title) values ($1, 'system_alert', 't') returning id`,
      [a.accountId],
    );
    const insert = (attempts: number) =>
      db.query(
        `insert into public.notification_delivery (account_id, notification_id, channel, attempts) values ($1, $2, 'email', $3)`,
        [a.accountId, n.rows[0]!.id, attempts],
      );
    await expect(insert(5)).rejects.toThrow(/check constraint/);
    await insert(4);
    await expect(insert(0)).rejects.toThrow(/duplicate key/);
  });

  it('RULE-042 link codes are single-use and an external user links to one account at a time', async () => {
    const code = () =>
      db.query(
        `insert into public.link_code (account_id, channel, code_hash, expires_at)
         values ($1, 'telegram', 'hash-1', now() + interval '10 minutes')`,
        [a.accountId],
      );
    await code();
    await expect(code()).rejects.toThrow(/link_code_hash_uk/);

    const link = (accountId: string) =>
      db.query(
        `insert into public.channel_link (account_id, channel, external_user_id) values ($1, 'telegram', '12345')`,
        [accountId],
      );
    await link(a.accountId);
    await expect(link(b.accountId)).rejects.toThrow(/channel_link_active_uk/);
  });

  it('RULE-054 a budget alert is sent once per threshold per month', async () => {
    const insert = () =>
      db.query(
        `insert into public.budget_alert (account_id, usage_month, threshold) values ($1, '2026-11-01', 80)`,
        [a.accountId],
      );
    await insert();
    await expect(insert()).rejects.toThrow(/duplicate key/);
  });

  it('RULE-063 exports expire 7 days after they are ready; one export at a time', async () => {
    const e = await db.query<{ days: number }>(
      `insert into public.export_job (account_id, status, ready_at) values ($1, 'ready', '2026-11-01T00:00:00Z')
       returning extract(epoch from (expires_at - ready_at)) / 86400 as days`,
      [a.accountId],
    );
    expect(Number(e.rows[0]!.days)).toBe(7);
    await db.query(`insert into public.export_job (account_id) values ($1)`, [a.accountId]);
    await expect(
      db.query(`insert into public.export_job (account_id) values ($1)`, [a.accountId]),
    ).rejects.toThrow(/export_job_one_in_progress/);
  });

  it('RULE-018 retention is between 30 and 730 days', async () => {
    await expect(
      db.query(`update public.owner_settings set retention_days = 29 where account_id = $1`, [a.accountId]),
    ).rejects.toThrow(/check constraint/);
    await db.query(`update public.owner_settings set retention_days = 730 where account_id = $1`, [
      a.accountId,
    ]);
  });

  it('RULE-051 an AI connection is stored only with a passing test and a secret reference', async () => {
    const secret = await db.query<{ id: string }>(
      `insert into secure.secret (account_id, ciphertext, iv, wrapped_dek, kek_version)
       values ($1, '\\x00', '\\x000000000000000000000000', '\\x00', 1) returning id`,
      [a.accountId],
    );
    await expect(
      db.query(
        `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id)
         values ($1, 'chat', 'primary', 'anthropic', 'abcd', $2)`,
        [a.accountId, secret.rows[0]!.id],
      ),
    ).rejects.toThrow(/not-null|null value/);
    await db.query(
      `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, tested_at)
       values ($1, 'chat', 'primary', 'anthropic', 'abcd', $2, now())`,
      [a.accountId, secret.rows[0]!.id],
    );
  });

  it('updated_at is maintained by trigger', async () => {
    const t = await db.query<{ id: string; updated_at: Date }>(
      `insert into public.task (account_id, title, updated_at) values ($1, 't', '2000-01-01') returning id, updated_at`,
      [a.accountId],
    );
    const u = await db.query<{ updated_at: Date }>(
      `update public.task set title = 't2' where id = $1 returning updated_at`,
      [t.rows[0]!.id],
    );
    expect(new Date(u.rows[0]!.updated_at).getUTCFullYear()).toBeGreaterThan(2000);
  });

  it('full-text search covers Arabic and English text', async () => {
    await db.query(
      `insert into public.note (account_id, body) values ($1, 'اجتماع مع الهيئة حول الأنظمة الجديدة')`,
      [a.accountId],
    );
    await db.query(
      `insert into public.note (account_id, body) values ($1, 'Meeting about new regulations')`,
      [a.accountId],
    );
    const ar = await db.query(
      `select id from public.note where account_id = $1 and tsv @@ plainto_tsquery('arabic', 'الأنظمة')`,
      [a.accountId],
    );
    const en = await db.query(
      `select id from public.note where account_id = $1 and tsv @@ plainto_tsquery('english', 'regulation')`,
      [a.accountId],
    );
    expect(ar.rows).toHaveLength(1);
    expect(en.rows).toHaveLength(1);
  });
});
