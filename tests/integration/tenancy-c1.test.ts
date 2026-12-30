import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import type { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DELETE as deleteTask } from '@/app/api/v1/tasks/[taskId]/route';
import { GET as getMe } from '@/app/api/v1/me/route';
import { PATCH as patchNote } from '@/app/api/v1/notes/[noteId]/route';
import { GET as listNotes, POST as createNote } from '@/app/api/v1/notes/route';
import { GET as getThread } from '@/app/api/v1/threads/[threadId]/route';
import { setContainerForTests } from '@/app/_server/container';
import { runInRequestScope, withAccountContext } from '@/lib/db/context';
import { AppError } from '@/lib/errors';

import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import {
  asMember,
  createMigratedDb,
  seedAccount,
  seedMember,
  type SeededAccount,
  type TxLike,
} from './support/db';
import { pgliteGlobalDb, pgliteTenantDb } from './support/pglite-db';
import { accountTables, seedEveryArea } from './support/slice9';

/**
 * CR-020 slice C1 (US-119, FR-137, NFR-032, RULE-118; ADR-022, ADR-030, ADR-038): the tenancy core. The app reaches
 * the database as `msq_app` with a per-transaction account context; Row Level Security is the wall between
 * accounts and between the members of one account. Two-account harness (TC-444), roles catalogue, missing
 * context, private rows, identity split, `X-Account-Id`, removed membership and the state guard.
 */

const root = path.resolve(import.meta.dirname, '../..');

/** API-080 needs an idempotency key on every create. */
const noteRequest = (cookie: string, body: string, headers: Record<string, string> = {}) =>
  apiRequest('POST', '/notes', {
    cookie,
    body: { body },
    headers: { 'idempotency-key': crypto.randomUUID(), ...headers },
  });

describe('US-119 roles catalogue (ADR-022 §1, SEC-069, SEC-075)', () => {
  let pg: PGlite;
  beforeAll(async () => {
    pg = await createMigratedDb();
  }, 60_000);
  afterAll(async () => pg.close());

  const one = async <T>(sql: string, params: unknown[] = []) => (await pg.query<T>(sql, params)).rows;

  it('US-119 msq_app is bound by RLS: no BYPASSRLS, no superuser, owns nothing, member of no role', async () => {
    const roles = await one<{ rolname: string; rolbypassrls: boolean; rolsuper: boolean }>(
      `select rolname, rolbypassrls, rolsuper from pg_roles
       where rolname in ('msq_app', 'msq_system', 'msq_global', 'msq_staff') order by rolname`,
    );
    expect(roles).toEqual([
      { rolname: 'msq_app', rolbypassrls: false, rolsuper: false },
      { rolname: 'msq_global', rolbypassrls: false, rolsuper: false },
      { rolname: 'msq_staff', rolbypassrls: false, rolsuper: false },
      { rolname: 'msq_system', rolbypassrls: true, rolsuper: false },
    ]);
    const owned = await one(
      `select c.relname from pg_class c join pg_roles r on r.oid = c.relowner
       where r.rolname in ('msq_app', 'msq_global', 'msq_staff')`,
    );
    expect(owned).toEqual([]);
    const memberships = await one(
      `select r.rolname from pg_auth_members m join pg_roles r on r.oid = m.member
       where r.rolname in ('msq_app', 'msq_global', 'msq_staff', 'msq_system')`,
    );
    expect(memberships).toEqual([]);
  });

  it('US-119 NFR-032 every table with account data has a policy for msq_app, or no grant to it at all', async () => {
    const tables = await one<{ t: string; granted: boolean; policies: number }>(
      `select n.nspname || '.' || c.relname as t,
              has_table_privilege('msq_app', c.oid, 'select') as granted,
              (select count(*)::int from pg_policy p where p.polrelid = c.oid and 'msq_app'::regrole = any(p.polroles))
                as policies
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname in ('public', 'ops', 'secure')
         and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'account_id')`,
    );
    expect(tables.length).toBeGreaterThan(40);
    expect(tables.filter((r) => r.granted && r.policies === 0).map((r) => r.t)).toEqual([]);
    // Login-level tables are never the tenant's (identity split, ADR-022 amendment rev 3).
    const tenantOnLogin = await one(
      `select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where c.relkind = 'r' and n.nspname in ('identity', 'platform')
         and (has_table_privilege('msq_app', c.oid, 'select') or has_table_privilege('msq_app', c.oid, 'update'))`,
    );
    expect(tenantOnLogin).toEqual([]);
    for (const t of ['ops.user_session', 'ops.auth_challenge', 'ops.auth_email_code', 'ops.reauth_grant']) {
      expect(
        (await one<{ ok: boolean }>(`select has_table_privilege('msq_app', $1, 'select') as ok`, [t]))[0]!.ok,
        t,
      ).toBe(false);
    }
  });

  it('US-119 SEC-058 the tenant cannot write the account row except its name, nor limits or memberships', async () => {
    const columns = await one<{ table_name: string; column_name: string; privilege_type: string }>(
      `select table_name, column_name, privilege_type from information_schema.column_privileges
       where grantee = 'msq_app' and table_schema = 'public'
         and table_name in ('account', 'account_limit', 'membership') and privilege_type <> 'SELECT'
       order by 1, 2, 3`,
    );
    expect(columns).toEqual([{ table_name: 'account', column_name: 'name', privilege_type: 'UPDATE' }]);
  });

  it('US-119 SEC-057 the tenant may change only the scheduling columns of its own jobs', async () => {
    const columns = await one<{ column_name: string }>(
      `select column_name from information_schema.column_privileges
       where grantee = 'msq_app' and table_schema = 'ops' and table_name = 'job' and privilege_type = 'UPDATE'
       order by 1`,
    );
    expect(columns.map((c) => c.column_name)).toEqual([
      'last_error_code',
      'lock_token',
      'run_at',
      'status',
      'updated_at',
    ]);
    expect(
      (await one<{ ok: boolean }>(`select has_table_privilege('msq_app', 'ops.job', 'delete') as ok`))[0]!.ok,
    ).toBe(false);
  });

  it('US-119 the login connection reads no account content', async () => {
    for (const t of ['public.thread', 'public.message', 'public.note', 'public.kb_item', 'secure.secret']) {
      const [row] = await one<{ ok: boolean }>(
        `select has_table_privilege('msq_global', $1, 'select') as ok`,
        [t],
      );
      expect(row!.ok, t).toBe(false);
    }
  });

  it('US-119 W-C1a SEC-085 cross-schema grants: each role reaches only its own plane', async () => {
    const PRIVS = ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'];
    const privileged = async (role: string, schemas: string[]) =>
      (
        await one<{ t: string; p: string }>(
          `select n.nspname || '.' || c.relname as t, p.p
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
           cross join unnest($3::text[]) as p(p)
           where c.relkind in ('r', 'v', 'm', 'p') and n.nspname = any($2::text[])
             and (has_table_privilege($1, c.oid, p.p)
                  or (p.p in ('select', 'insert', 'update')
                      and exists (select 1 from pg_attribute a
                                  where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
                                    and has_column_privilege($1, c.oid, a.attnum, p.p))))
           order by 1, 2`,
          [role, schemas, PRIVS],
        )
      ).map((r) => `${r.t}:${r.p}`);

    // The tenant has nothing in the login and platform schemas, not even schema usage.
    expect(await privileged('msq_app', ['identity', 'platform'])).toEqual([]);
    const usage = await one<{ s: string }>(
      `select nspname as s from pg_namespace where nspname in ('identity', 'platform')
         and (has_schema_privilege('msq_app', oid, 'usage') or has_schema_privilege('msq_staff', oid, 'usage'))`,
    );
    expect(usage).toEqual([]);
    // Nobody but the system role may truncate, reference or add triggers to app tables.
    for (const role of ['msq_app', 'msq_global', 'msq_staff']) {
      const extra = (await privileged(role, ['public', 'ops', 'secure', 'identity', 'platform'])).filter(
        (x) => /:(truncate|references|trigger)$/u.test(x),
      );
      expect(extra, role).toEqual([]);
    }
    // The staff role reaches the closed list of `staff_view` and nothing behind it (ADR-027, W-C3b).
    expect(await privileged('msq_staff', ['public', 'ops', 'secure', 'identity', 'platform'])).toEqual([]);
    expect(await privileged('msq_staff', ['staff_view'])).toEqual([
      'staff_view.account_numbers:select',
      'staff_view.account_summary:select',
      'staff_view.app_use:select',
      'staff_view.member_list:select',
      'staff_view.plan_list:select',
      'staff_view.platform_setting:select',
    ]);
    // The login role: login-level tables, the person profile, and the closed list of D-C1-2 (no account content).
    const allowedGlobal = new Set([
      'identity.login:delete',
      'identity.login:insert',
      'identity.login:select',
      'identity.login:update',
      // CR-020 C2: the sign-up that waits for its code, and the insert-only login history.
      ...['delete', 'insert', 'select', 'update'].map((p) => `identity.signup_pending:${p}`),
      'identity.login_activity:insert',
      // RULE-136: the backup codes of the customer logins (keyed hashes).
      ...['delete', 'insert', 'select', 'update'].map((p) => `identity.mfa_backup_code:${p}`),
      // CR-020 C3 (ADR-042): the staff sign-in. Nobody can be deleted, and the audit log can only grow.
      ...['insert', 'select', 'update'].map((p) => `platform.staff:${p}`),
      ...['insert', 'select'].map((p) => `platform.staff_audit:${p}`),
      ...[
        'backup_code',
        'challenge',
        'credential',
        'invitation',
        'lockout',
        'password_reset',
        'session',
        'totp_factor',
      ].flatMap((t) => ['delete', 'insert', 'select', 'update'].map((p) => `platform.staff_${t}:${p}`)),
      ...[
        'user_session',
        'auth_challenge',
        'auth_email_code',
        'auth_lockout',
        'login_attempt',
        'reauth_grant',
        'rate_limit_bucket',
      ].flatMap((t) => ['delete', 'insert', 'select', 'update'].map((p) => `ops.${t}:${p}`)),
      // CR-020 C3 (RULE-125): an error is written once and never read or changed by this role.
      'ops.error_event:insert',
      'public.app_user:select',
      'public.app_user:update',
      'public.activity_log:insert',
      'ops.job:insert',
      'ops.job:select',
      'ops.job:update',
      'public.owner_settings:select',
      ...['inbound_event', 'unlinked_contact'].flatMap((t) =>
        ['delete', 'insert', 'select', 'update'].map((p) => `public.${t}:${p}`),
      ),
    ]);
    const global = await privileged('msq_global', ['public', 'ops', 'secure', 'identity', 'platform']);
    expect(global).toEqual(expect.arrayContaining(['identity.login:select', 'public.activity_log:insert']));
    expect(global.filter((x) => !allowedGlobal.has(x))).toEqual([]);
    expect(await privileged('msq_app', ['public'])).toContain('public.note:select'); // the query is not vacuous
    // Column grants of the login role on the profile and settings stay narrow.
    const columns = await one<{ c: string }>(
      `select table_name || '.' || column_name || ':' || lower(privilege_type) as c
       from information_schema.column_privileges
       where grantee = 'msq_global' and table_schema = 'public' and table_name in ('app_user', 'owner_settings')
       order by 1`,
    );
    expect(columns.map((r) => r.c)).toEqual([
      'app_user.created_at:select',
      'app_user.display_name:select',
      'app_user.display_name:update',
      'app_user.email:select',
      'app_user.id:select',
      'owner_settings.account_id:select',
      'owner_settings.time_zone:select',
      'owner_settings.ui_language:select',
    ]);
    // Default privileges of the new schemas give nothing to client or app roles (future tables included).
    const defaults = await one<{ acl: string }>(
      `select d.defaclacl::text as acl from pg_default_acl d join pg_namespace n on n.oid = d.defaclnamespace
       where n.nspname in ('identity', 'platform')`,
    );
    for (const row of defaults)
      expect(row.acl).not.toMatch(/\b(anon|authenticated|msq_app|msq_global|msq_staff)=/u);
    // The tenant runs no function of the login and platform schemas.
    const fns = await one<{ f: string }>(
      `select p.oid::regprocedure::text as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname in ('identity', 'platform') and has_function_privilege('msq_app', p.oid, 'execute')`,
    );
    expect(fns).toEqual([]);
    // CR-020 C3: every other role has the closed list. The set-up link of the owner is made only in the SQL editor.
    const executable = async (role: string) =>
      (
        await one<{ f: string }>(
          `select n.nspname || '.' || p.proname as f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('identity', 'platform', 'staff_view') and has_function_privilege($1, p.oid, 'execute')
           order by 1`,
          [role],
        )
      ).map((r) => r.f);
    expect(await executable('anon')).toEqual([]);
    expect(await executable('authenticated')).toEqual([]);
    expect(await executable('msq_global')).toEqual(['platform.staff_permissions_valid']);
    expect(await executable('msq_system')).toEqual([
      'platform.catalogue_file_deleted',
      'platform.claim_daily_summary',
      'platform.clean_up_error_log',
      'platform.clean_up_staff_records',
      'platform.daily_summary',
      'platform.end_daily_summary',
      'platform.expired_catalogue_files',
      'platform.group_errors',
    ]);
    expect(await executable('msq_staff')).toEqual([
      'platform.prices_json', // only read; `staff_view.plan_list` calls it
      'staff_view.account_addons',
      'staff_view.account_agents',
      'staff_view.account_limits',
      'staff_view.account_places',
      'staff_view.account_prices',
      'staff_view.add_catalogue_knowledge',
      'staff_view.agent_usage',
      'staff_view.ai_connection_totals',
      'staff_view.catalogue_agent',
      'staff_view.catalogue_agents',
      'staff_view.catalogue_knowledge',
      'staff_view.catalogue_knowledge_file',
      'staff_view.delete_catalogue_agent',
      'staff_view.error_log',
      'staff_view.error_log_filters',
      'staff_view.find_login',
      'staff_view.finish_agent_test',
      'staff_view.grant_addon',
      'staff_view.knowledge_read',
      'staff_view.open_workspace',
      'staff_view.platform_ai_connections',
      'staff_view.platform_ai_secret',
      'staff_view.platform_totals',
      'staff_view.publish_catalogue_version',
      'staff_view.record_knowledge_access',
      'staff_view.record_view',
      'staff_view.reject_catalogue_version',
      'staff_view.remove_catalogue_knowledge',
      'staff_view.remove_platform_ai_connection',
      'staff_view.require_staff',
      'staff_view.save_catalogue_draft',
      'staff_view.save_language_check',
      'staff_view.save_plan',
      'staff_view.save_platform_ai_connection',
      'staff_view.search_test_expertise',
      'staff_view.search_usage',
      'staff_view.search_usage_totals',
      'staff_view.set_account_discount',
      'staff_view.set_account_limits',
      'staff_view.set_account_state',
      'staff_view.set_account_subscription',
      'staff_view.set_apps_open',
      'staff_view.set_catalogue_agent',
      'staff_view.set_catalogue_agent_accounts',
      'staff_view.set_catalogue_knowledge',
      'staff_view.set_contact_email',
      'staff_view.set_daily_summary',
      'staff_view.set_login_state',
      'staff_view.set_platform_ai_status',
      'staff_view.set_platform_setting',
      'staff_view.set_teams_channel',
      'staff_view.start_agent_test',
      'staff_view.start_knowledge_access',
      'staff_view.start_language_check',
      'staff_view.swap_account_agent',
      'staff_view.withdraw_catalogue_knowledge',
      'staff_view.workspace',
    ]);
  });

  it('US-119 SEC-097 no function of the platform can be run by every role', async () => {
    const open = await one<{ f: string }>(
      `select distinct p.oid::regprocedure::text as f
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
       where n.nspname in ('app', 'platform', 'staff_view', 'identity', 'ops', 'secure') and a.grantee = 0
       order by 1`,
    );
    expect(open.map((r) => r.f)).toEqual([]);
    // Look-ups by the id of any person or account are for the login and the system connection only.
    const lookUps = await one<{ role: string; f: string }>(
      `select r.role, f.f from unnest(array['msq_app', 'msq_staff', 'anon', 'authenticated']) as r(role)
       cross join unnest(array['app.can_open_account(uuid,uuid)', 'app.default_account_for(uuid)',
                               'app.open_account_role(uuid,uuid)']) as f(f)
       where has_function_privilege(r.role, f.f, 'execute')`,
    );
    expect(lookUps).toEqual([]);
  });

  it('US-119 SEC-071 no session-level account setting or advisory lock anywhere in the code or the migrations', () => {
    const files = [
      ...walk(path.join(root, 'src')).filter((f) => /\.(ts|tsx)$/u.test(f) && !f.endsWith('.test.ts')),
      ...walk(path.join(root, 'supabase/migrations')),
    ];
    const offenders = files.filter((f) => {
      const text = readFileSync(f, 'utf8');
      return (
        /set_config\(\s*'app\.[a-z_]+'\s*,[^)]*,\s*false\s*\)/iu.test(text) ||
        /\bset\s+(session\s+)?app\./iu.test(text) ||
        // Session-level advisory locks outlive the transaction on a pooled connection; only *_xact_lock.
        /\bpg_(try_)?advisory_lock(_shared)?\s*\(/iu.test(text)
      );
    });
    expect(offenders).toEqual([]);
  });
});

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)],
  );
}

describe('US-119 TC-444 two accounts: every table, every route (NFR-032, RULE-118)', () => {
  let app: TestApp;
  let other: SeededAccount;
  let cookie: string;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    app = await createTestApp();
    await seedEveryArea(app);
    other = await seedAccount(app.pg, 'Other', 'other@example.test');
    const insert = async (sql: string) =>
      (await app.pg.query<{ id: string }>(sql, [other.accountId, other.userId])).rows[0]!.id;
    ids.thread = await insert(
      `insert into public.thread (account_id, owner_user_id, title) values ($1, $2, 'B thread') returning id`,
    );
    ids.note = await insert(
      `insert into public.note (account_id, owner_user_id, body) values ($1, $2, 'B note') returning id`,
    );
    ids.task = await insert(
      `insert into public.task (account_id, owner_user_id, title) values ($1, $2, 'B task') returning id`,
    );
    ids.kb = await app.pg.transaction(async (tx) => {
      await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`); // the knowledge write rule (RULE-023)
      const res = await tx.query<{ id: string }>(
        `insert into public.kb_item (account_id, owner_user_id, body, scope, source_type, content_hash)
         values ($1, $2, 'B knowledge', 'shared', 'manual', md5('b')) returning id`,
        [other.accountId, other.userId],
      );
      return res.rows[0]!.id;
    });
  }, 120_000);
  afterAll(async () => app.close());

  it('US-119 TC-444 as account B, msq_app sees and changes no row of account A in any table', async () => {
    const tables = await accountTables(app);
    const a = app.owner.accountId;
    const checked: string[] = [];
    await asMember(app.pg, other, async (tx: TxLike) => {
      for (const t of tables) {
        const [schema, name] = t.split('.') as [string, string];
        const { rows } = await tx.query<{ sel: boolean; upd: boolean }>(
          `select has_table_privilege(current_user, $1, 'select') as sel, has_table_privilege(current_user, $1, 'update') as upd`,
          [t],
        );
        if (!rows[0]!.sel) continue; // no grant at all: nothing to read (catalogue test covers it)
        const seen = await tx.query<{ n: number }>(
          `select count(*)::int as n from ${schema}.${name} where account_id = $1`,
          [a],
        );
        expect(seen.rows[0]!.n, t).toBe(0);
        if (rows[0]!.upd) {
          const res = await tx.query(
            `update ${schema}.${name} set account_id = account_id where account_id = $1`,
            [a],
          );
          expect(res.affectedRows ?? 0, t).toBe(0);
        }
        checked.push(t);
      }
    });
    expect(checked.length).toBeGreaterThan(40);
    // The same rows are there for account A (so the check above means something).
    const own = await asMember(app.pg, app.owner, (tx) =>
      tx.query<{ n: number }>(`select count(*)::int as n from public.thread where account_id = $1`, [a]),
    );
    expect(own.rows[0]!.n).toBeGreaterThan(0);
  });

  it('US-119 TC-444 thread, note and task routes answer 404 for account B ids and B rows stay unchanged (full sweep: tenancy-c1-routes)', async () => {
    setContainerForTests(app.container);
    cookie = await signInOwner(app);
    const thread = await call(getThread, apiRequest('GET', `/threads/${ids.thread}`, { cookie }), {
      threadId: ids.thread!,
    });
    expect(thread.status).toBe(404);
    const note = await call(
      patchNote,
      apiRequest('PATCH', `/notes/${ids.note}`, { cookie, body: { body: 'hijack' } }),
      { noteId: ids.note! },
    );
    expect(note.status).toBe(404);
    const task = await call(deleteTask, apiRequest('DELETE', `/tasks/${ids.task}`, { cookie }), {
      taskId: ids.task!,
    });
    expect(task.status).toBe(404);
    const list = await call(listNotes, apiRequest('GET', '/notes', { cookie }));
    expect(JSON.stringify(await list.json())).not.toContain('B note');
    const rows = await app.db.query<{ body: string }>(`select body from public.note where id = $1`, [
      ids.note,
    ]);
    expect(rows).toEqual([{ body: 'B note' }]);
    expect(await app.db.query(`select id from public.task where id = $1`, [ids.task])).toHaveLength(1);
  });

  it('US-119 RULE-118 even a module that names account B explicitly gets nothing inside account A context', async () => {
    const ctx = { ...app.owner, actor: 'member' as const };
    await withAccountContext(ctx, async () => {
      await expect(app.container.kb.get(other.accountId, ids.kb!)).rejects.toBeInstanceOf(AppError);
      await expect(app.container.chat.getThread(other.accountId, ids.thread!, 'en')).rejects.toBeInstanceOf(
        AppError,
      );
      const page = await app.container.kb.list(other.accountId, { limit: 50 } as never);
      expect(page.items).toEqual([]);
    });
  });

  it('US-119 EC-184 a tab that still shows another account is refused with 409 ACCOUNT_SWITCHED', async () => {
    setContainerForTests(app.container);
    cookie = await signInOwner(app);
    const switched = await call(createNote, noteRequest(cookie, 'x', { 'x-account-id': other.accountId }));
    expect(switched.status).toBe(409);
    expect(((await switched.json()) as { code: string }).code).toBe('ACCOUNT_SWITCHED');
    const same = await call(
      createNote,
      noteRequest(cookie, 'from the right tab', { 'x-account-id': app.owner.accountId }),
    );
    expect(same.status).toBe(201);
  });

  it('US-119 ADR-032 the state guard: a read-only account reads but refuses writes; active again, writes work', async () => {
    setContainerForTests(app.container);
    cookie = await signInOwner(app);
    await app.db.query(`update public.account set state = 'read_only' where id = $1`, [app.owner.accountId]);
    try {
      const write = await call(createNote, noteRequest(cookie, 'blocked'));
      expect(write.status).toBe(403);
      expect(((await write.json()) as { code: string }).code).toBe('ACCOUNT_READ_ONLY');
      expect((await call(listNotes, apiRequest('GET', '/notes', { cookie }))).status).toBe(200);
      expect((await call(getMe, apiRequest('GET', '/me', { cookie }))).status).toBe(200);
      // The database refuses the same write even if a route forgot the guard (restrictive policy).
      await expect(
        withAccountContext({ ...app.owner, actor: 'member' }, () =>
          pgliteTenantDb(app.pg).query(`insert into public.note (account_id, body) values ($1, 'x')`, [
            app.owner.accountId,
          ]),
        ),
      ).rejects.toThrow(/row-level security/);
    } finally {
      await app.db.query(`update public.account set state = 'active' where id = $1`, [app.owner.accountId]);
    }
    expect((await call(createNote, noteRequest(cookie, 'ok'))).status).toBe(201);
  });

  it('US-119 EC-185 RULE-109 when the account can no longer be opened the next request is 403 MEMBERSHIP_ENDED', async () => {
    setContainerForTests(app.container);
    cookie = await signInOwner(app);
    await app.db.query(`update public.account set state = 'deactivated' where id = $1`, [
      app.owner.accountId,
    ]);
    try {
      const res = await call(listNotes, apiRequest('GET', '/notes', { cookie }));
      expect(res.status).toBe(403);
      expect(((await res.json()) as { code: string }).code).toBe('MEMBERSHIP_ENDED');
    } finally {
      await app.db.query(`update public.account set state = 'active' where id = $1`, [app.owner.accountId]);
    }
  });

  it('US-119 identity split: the login connection cannot read content, the tenant cannot read logins', async () => {
    await expect(pgliteGlobalDb(app.pg).query('select id from public.thread')).rejects.toThrow(
      /permission denied/,
    );
    await expect(
      withAccountContext({ ...app.owner, actor: 'member' }, () =>
        pgliteTenantDb(app.pg).query('select user_id from identity.login'),
      ),
    ).rejects.toThrow(/permission denied/);
    // Outside any context (a request before the session guard) nothing runs at all.
    await runInRequestScope(() =>
      expect(pgliteTenantDb(app.pg).query('select 1')).rejects.toMatchObject({
        code: 'TENANT_CONTEXT_MISSING',
      }),
    );
  });

  it('US-119 W-C1c SEC-081 a session token under any name but __Host-msq_session is ignored (cookie tossing)', async () => {
    setContainerForTests(app.container);
    cookie = await signInOwner(app);
    const token = cookie.slice(cookie.indexOf('=') + 1);
    // A sibling host can set `Domain=<parent>` cookies, but never a `__Host-` one: those names are not read.
    for (const tossed of [
      `msq_session=${token}`,
      `__Secure-msq_session=${token}`,
      `__host-msq_session=${token}`,
    ]) {
      const res = await call(listNotes, apiRequest('GET', '/notes', { cookie: tossed }));
      expect(res.status, tossed).toBe(401);
    }
    expect((await call(listNotes, apiRequest('GET', '/notes', { cookie }))).status).toBe(200);
  });

  it('US-119 W-C1c ADR-038 §1 customer routes answer 404 on the admin host and on any unknown host', async () => {
    setContainerForTests(app.container);
    cookie = await signInOwner(app);
    const saved = { app: process.env.APP_HOST, admin: process.env.ADMIN_HOST };
    const onHost = (host: string) =>
      new Request(`https://${host}/api/v1/notes`, {
        headers: {
          cookie,
          'accept-language': 'en',
          'x-forwarded-for': '198.51.100.7',
          'x-account-id': app.owner.accountId,
        },
      });
    try {
      process.env.APP_HOST = 'msq.test';
      process.env.ADMIN_HOST = 'admin.msq.test';
      expect((await call(listNotes, onHost('msq.test'))).status).toBe(200);
      for (const host of ['msq-git-branch.vercel.app', '203.0.113.9', 'evil.test']) {
        const res = await call(listNotes, onHost(host));
        expect(res.status, host).toBe(404);
        expect(((await res.json()) as { code: string }).code).toBe('NOT_FOUND');
      }
      // The customer session cookie sent to the admin host opens nothing there either. CR-028: notes are served there for the
      // workspace of the platform owner, but only the staff session counts.
      expect((await call(listNotes, onHost('admin.msq.test'))).status).toBe(401);
      expect((await call(getMe, onHost('admin.msq.test'))).status).toBe(404);
    } finally {
      if (saved.app === undefined) delete process.env.APP_HOST;
      else process.env.APP_HOST = saved.app;
      if (saved.admin === undefined) delete process.env.ADMIN_HOST;
      else process.env.ADMIN_HOST = saved.admin;
    }
  });
});

describe('US-120 ADR-030 private rows of another member stay private (groundwork in C1)', () => {
  let pg: PGlite;
  let owner: SeededAccount;
  let member: string;
  beforeAll(async () => {
    pg = await createMigratedDb();
    owner = await seedAccount(pg, 'Team', 'lead@example.test');
    member = await seedMember(pg, owner.accountId, 'member@example.test');
    await pg.query(`insert into public.note (account_id, owner_user_id, body) values ($1, $2, 'lead only')`, [
      owner.accountId,
      owner.userId,
    ]);
    await pg.transaction(async (tx) => {
      await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
      await tx.query(
        `insert into public.kb_item (account_id, owner_user_id, body, scope, source_type, content_hash, share_scope)
         values ($1, $2, 'shared with all', 'shared', 'manual', md5('1'), 'account'),
                ($1, $2, 'private draft', 'shared', 'manual', md5('2'), 'private')`,
        [owner.accountId, owner.userId],
      );
    });
  }, 60_000);
  afterAll(async () => pg.close());

  it('US-120 RULE-118 a member sees none of another member’s private rows and cannot write as them', async () => {
    const ctx = { accountId: owner.accountId, userId: member };
    const notes = await asMember(pg, ctx, (tx) => tx.query('select body from public.note'));
    expect(notes.rows).toEqual([]);
    const ownNotes = await asMember(pg, owner, (tx) => tx.query('select body from public.note'));
    expect(ownNotes.rows).toEqual([{ body: 'lead only' }]);
    await expect(
      asMember(pg, ctx, (tx) =>
        tx.query(`insert into public.note (account_id, owner_user_id, body) values ($1, $2, 'as the lead')`, [
          owner.accountId,
          owner.userId,
        ]),
      ),
    ).rejects.toThrow(/row-level security/);
    // A row written in the member's context belongs to the member (column default from the context).
    const mine = await asMember(pg, ctx, (tx) =>
      tx.query<{ owner_user_id: string }>(
        `insert into public.note (account_id, body) values ($1, 'mine') returning owner_user_id`,
        [owner.accountId],
      ),
    );
    expect(mine.rows).toEqual([{ owner_user_id: member }]);
  });

  it('US-120 ADR-030 §2 knowledge shared with the account is visible to members; private items are not', async () => {
    const seen = await asMember(pg, { accountId: owner.accountId, userId: member }, (tx) =>
      tx.query<{ body: string }>('select body from public.kb_item order by body'),
    );
    expect(seen.rows).toEqual([{ body: 'shared with all' }]);
  });
});
