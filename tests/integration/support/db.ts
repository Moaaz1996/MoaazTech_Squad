import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';

const root = path.resolve(import.meta.dirname, '../../..');
export const MIGRATIONS_DIR = path.join(root, 'supabase/migrations');
/**
 * CR-020 C1: the first Wave C migration. Tests of earlier migrations stop before it (their "policies and grants
 * unchanged" checks are about their own step); the C1 steps have their own rehearsal test.
 */
export const WAVE_C_FIRST = '20261219000000_wave_c_roles_and_context.sql';

/** Migration files in the order Supabase applies them (timestamp prefix, lexical order). */
export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

/** CR-020 C3: accounts that tests make active by SQL get a live plan (see the file). */
export const LIVE_SUBSCRIPTIONS_SQL = readFileSync(
  path.join(root, 'tests/support/live-subscriptions.sql'),
  'utf8',
);

/**
 * Creates an in-memory Postgres (PGlite, WASM) with the Supabase shim and all migrations applied.
 * Used because the Supabase local stack needs Docker images that are not always reachable (see progress.md).
 */
export async function createMigratedDb(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles()) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  await db.exec(LIVE_SUBSCRIPTIONS_SQL);
  return db;
}

export interface SeededAccount {
  accountId: string;
  userId: string;
}

/**
 * Inserts one active individual account with its owner (person, membership, login), as the owner bootstrap does
 * (CR-020 C1: the person is no longer a column of the account; `membership` links them, ADR-027).
 */
export async function seedAccount(db: PGlite, name: string, email: string): Promise<SeededAccount> {
  const user = await db.query<{ id: string }>(
    'insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id',
    [email],
  );
  const account = await db.query<{ id: string }>(
    `insert into public.account (name, type, region, state, activated_at, state_changed_at)
     values ($1, 'individual', 'eu', 'active', now(), now()) returning id`,
    [name],
  );
  const userId = user.rows[0]!.id;
  const accountId = account.rows[0]!.id;
  await db.query('insert into public.app_user (id, email) values ($1, $2)', [userId, email]);
  await db.query(
    `insert into public.membership (account_id, user_id, role, account_type) values ($1, $2, 'owner', 'individual')`,
    [accountId, userId],
  );
  await db.query(
    `insert into identity.login (user_id, email_norm, last_account_id) values ($1, lower(btrim($2)), $3)`,
    [userId, email, accountId],
  );
  await db.query('insert into public.owner_settings (account_id) values ($1)', [accountId]);
  return { accountId, userId };
}

/**
 * The pre-C1 shape (account with its owner in `app_user.account_id`), for the tests of earlier migrations that stop
 * before CR-020 C1 (`20261219…_wave_c_*`), and for the C1 rehearsal itself.
 */
export async function seedLegacyAccount(db: PGlite, name: string, email: string): Promise<SeededAccount> {
  const user = await db.query<{ id: string }>(
    'insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id',
    [email],
  );
  const account = await db.query<{ id: string }>(
    'insert into public.account (name) values ($1) returning id',
    [name],
  );
  const userId = user.rows[0]!.id;
  const accountId = account.rows[0]!.id;
  await db.query('insert into public.app_user (id, account_id, email) values ($1, $2, $3)', [
    userId,
    accountId,
    email,
  ]);
  await db.query('insert into public.owner_settings (account_id) values ($1)', [accountId]);
  return { accountId, userId };
}

/**
 * CR-021 (RULE-138): a team is created only by its payment, which is not built yet; tests insert one for an existing person.
 * `active` also gets a plan (tests/support/live-subscriptions.sql); `read_only` waits and has none.
 */
export async function seedOrganization(
  db: PGlite,
  ownerUserId: string,
  name: string,
  state: 'read_only' | 'active' = 'read_only',
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `with a as (insert into public.account (name, type, region, state, activated_at, state_changed_at)
                values ($1, 'organization', 'eu', $3, case when $3 = 'active' then now() end, now()) returning id),
          m as (insert into public.membership (account_id, user_id, role, account_type)
                select a.id, $2::uuid, 'owner', 'organization' from a),
          s as (insert into public.owner_settings (account_id, ui_language, report_language)
                select a.id, 'en', 'en' from a)
     select id from a`,
    [name, ownerUserId, state],
  );
  return rows[0]!.id;
}

/** CR-020 C3 (RULE-132): the limits come from the plan; gives one account a plan of its own with these limits. */
export async function setPlanLimits(
  db: PGlite,
  accountId: string,
  limits: { agents?: number; tasks?: number; seats?: number; invitationsPerDay?: number },
): Promise<void> {
  // RULE-139: in an organization the tasks are those of one member, from a member plan of its own.
  await db.query(
    `with e as (select a.type, l.* from public.account a, app.account_entitlements(a.id) l where a.id = $1),
     m as (
       insert into platform.plan (code, name_en, name_ar, kind, account_type, seat_limit, enabled_agent_limit,
                                  invitations_per_day, storage_quota_bytes, active_task_limit, platform_search_monthly_limit)
       select 'member-' || substr(gen_random_uuid()::text, 1, 18), 'Test member', 'Test member', 'paid', 'member', 1, 1, 0, 0,
              coalesce($5, 5), 300
       from e where e.type = 'organization' returning id),
     p as (
       insert into platform.plan (code, name_en, name_ar, kind, account_type, seat_limit, enabled_agent_limit,
                                  invitations_per_day, storage_quota_bytes, active_task_limit, platform_search_monthly_limit,
                                  all_agents, member_plan_id)
       select 'test-' || substr(gen_random_uuid()::text, 1, 18), 'Test', 'Test', 'paid', e.type, coalesce($2, e.seat_limit),
              coalesce($3, e.enabled_agent_limit), coalesce($4, e.invitations_per_day), e.storage_quota_bytes,
              case e.type when 'organization' then 0 else coalesce($5, e.active_task_limit) end,
              e.platform_search_monthly_limit, true, (select id from m)
       from e returning id)
     update public.account_subscription s set plan_id = p.id from p where s.account_id = $1`,
    [
      accountId,
      limits.seats ?? null,
      limits.agents ?? null,
      limits.invitationsPerDay ?? null,
      limits.tasks ?? null,
    ],
  );
}

/** Adds a second person to an account as a plain member (two-member isolation tests, ADR-030). */
export async function seedMember(
  db: PGlite,
  accountId: string,
  email: string,
  role: 'admin' | 'member' = 'member',
): Promise<string> {
  const user = await db.query<{ id: string }>(
    'insert into auth.users (email, email_confirmed_at) values ($1, now()) returning id',
    [email],
  );
  const userId = user.rows[0]!.id;
  await db.query('insert into public.app_user (id, email) values ($1, $2)', [userId, email]);
  await db.query(
    `update public.account set type = 'organization', name = coalesce(name, 'Org') where id = $1`,
    [accountId],
  );
  await db.query(
    `insert into public.membership (account_id, user_id, role, account_type) values ($1, $2, $3, 'organization')`,
    [accountId, userId, role],
  );
  await db.query(`insert into identity.login (user_id, email_norm) values ($1, lower(btrim($2)))`, [
    userId,
    email,
  ]);
  return userId;
}

/**
 * Runs `fn` as the tenant role `msq_app` with an account context (CR-020 C1), the way every request, job and
 * webhook reaches the database.
 */
export async function asMember<T>(
  db: PGlite,
  ctx: { accountId: string; userId: string; actor?: 'member' | 'job' | 'channel' },
  fn: (tx: TxLike) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.exec('set local role msq_app');
    await tx.query(`select set_config('app.account_id', $1, true)`, [ctx.accountId]);
    await tx.query(`select set_config('app.user_id', $1, true)`, [ctx.userId]);
    await tx.query(`select set_config('app.actor', $1, true)`, [ctx.actor ?? 'member']);
    return fn(tx);
  });
}

/**
 * Runs `fn` inside a transaction as the `authenticated` role with the given user's JWT `sub` and assurance
 * level (`aal2` = password + TOTP, the only level the policies accept, SEC-001).
 */
export async function asUser<T>(
  db: PGlite,
  userId: string,
  fn: (tx: TxLike) => Promise<T>,
  aal: 'aal1' | 'aal2' = 'aal2',
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, aal }),
    ]);
    await tx.exec('set local role authenticated');
    return fn(tx);
  });
}

export interface TxLike {
  query<R>(sql: string, params?: unknown[]): Promise<{ rows: R[]; affectedRows?: number }>;
  exec(sql: string): Promise<unknown>;
}
