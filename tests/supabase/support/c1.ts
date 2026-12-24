import type postgres from 'postgres';

/**
 * CR-020 C1 helpers for the Supabase local stack tests.
 *
 * Rows private to a member take `owner_user_id default app.current_user_id()` (ADR-030, migration M3). These tests
 * insert as the database owner, outside any account context, so each test connection starts with a test user as a
 * startup parameter (test connections only; the app sets the value per transaction, SEC-071).
 */
export const TEST_OWNER_ID = '00000000-0000-4000-8000-0000000c1001';

export function withTestUser(url: string, userId = TEST_OWNER_ID): string {
  const parsed = new URL(url);
  parsed.searchParams.set('app.user_id', userId);
  return parsed.toString();
}

/**
 * One active individual account with its owner, as the owner bootstrap creates it (person, membership, login).
 * The `auth.users` row must exist already.
 */
export async function seedOwnerAccount(
  sql: postgres.Sql,
  ids: { accountId: string; userId: string; email: string; name: string },
): Promise<void> {
  await sql`insert into public.account (id, name, type, region, state, activated_at, state_changed_at)
            values (${ids.accountId}, ${ids.name}, 'individual', 'eu', 'active', now(), now())`;
  await sql`insert into public.app_user (id, email) values (${ids.userId}, ${ids.email})`;
  await sql`insert into public.membership (account_id, user_id, role, account_type)
            values (${ids.accountId}, ${ids.userId}, 'owner', 'individual')`;
  await sql`insert into identity.login (user_id, email_norm, last_account_id)
            values (${ids.userId}, lower(btrim(${ids.email})), ${ids.accountId})`;
  // CR-020 C3 (RULE-132): an account acts only with a live subscription.
  await sql`insert into public.account_subscription (account_id, plan_id, status, reason)
            select ${ids.accountId}, p.id, 'active', 'test' from platform.plan p where p.code = 'internal'`;
}

/** Removes what {@link seedOwnerAccount} created (the account cascade takes the account rows). */
export async function dropOwnerAccount(
  sql: postgres.Sql,
  ids: { accountId: string; userId: string },
): Promise<void> {
  await sql`delete from public.account where id = ${ids.accountId}`;
  await sql`delete from identity.login where user_id = ${ids.userId}`;
  await sql`delete from public.app_user where id = ${ids.userId}`;
}
