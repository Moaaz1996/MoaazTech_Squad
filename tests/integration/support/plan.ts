import type { TestApp } from './app';

/**
 * CR-020 C3: ends and gives back the plan of the test account. "Live" is judged by the database clock, which the tests cannot
 * move, so the end is put a moment into the past; `since` is the app-clock instant from which the account can act again.
 */
export async function endPlan(app: TestApp, accountId = app.owner.accountId): Promise<void> {
  await app.db.query(
    `update public.account_subscription
     set starts_at = now() - interval '20 days', ends_at = now() - interval '1 second' where account_id = $1`,
    [accountId],
  );
}

export async function givePlan(
  app: TestApp,
  since: Date | null = null,
  accountId = app.owner.accountId,
): Promise<void> {
  await app.db.query(
    `update public.account_subscription set ends_at = null, live_since = coalesce($2, timestamptz '2000-01-01') where account_id = $1`,
    [accountId, since],
  );
}
