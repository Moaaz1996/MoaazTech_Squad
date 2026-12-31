import { one, type Db } from '@/lib/db/types';
import type { AgreedPriceRow } from '@/lib/price';

/** SQL of the open account (tenant connection: Row Level Security shows only the account of the context). */
export interface AccountRow {
  id: string;
  type: 'individual' | 'organization';
  name: string | null;
  region: 'eu';
  state: 'read_only' | 'active' | 'deactivated' | 'deleting';
  created_at: Date;
  activated_at: Date | null;
  delete_after: Date | null;
}

export async function findAccount(db: Db, accountId: string): Promise<AccountRow | undefined> {
  const [row] = await db.query<AccountRow>(
    `select id, type, name, region, state, created_at, activated_at, delete_after
     from public.account where id = $1`,
    [accountId],
  );
  return row;
}

export interface SubscriptionRow {
  plan_id: string;
  plan_name_en: string;
  plan_name_ar: string;
  status: 'trial' | 'active' | 'expired' | 'cancelled';
  live: boolean;
  starts_at: Date;
  ends_at: Date | null;
}

export async function currentSubscription(db: Db): Promise<SubscriptionRow | undefined> {
  const [row] = await db.query<SubscriptionRow>(
    `select plan_id, plan_name_en, plan_name_ar, status, live, starts_at, ends_at from app.current_subscription()`,
  );
  return row;
}

/** RULE-159: what the open account pays; only its owner gets a row. */
export async function currentPrice(db: Db): Promise<AgreedPriceRow | undefined> {
  const [row] = await db.query<AgreedPriceRow>(`select * from app.current_subscription_price()`);
  return row;
}

/** The limits that hold now: the account's own value, else the plan's (ADR-040 §5). */
export interface EntitlementsRow {
  seat_limit: number;
  enabled_agent_limit: number;
  invitations_per_day: number;
  storage_quota_bytes: unknown;
  active_task_limit: number;
  platform_search_monthly_limit: number;
}

export async function currentEntitlements(db: Db): Promise<EntitlementsRow | undefined> {
  const [row] = await db.query<EntitlementsRow>(`select * from app.current_account_entitlements()`);
  return row;
}

export async function activeTaskLimit(db: Db): Promise<number> {
  const [row] = await db.query<{ n: number }>(`select app.current_active_task_limit() as n`);
  return row?.n ?? 0;
}

export interface UsageRow {
  members: number;
  storage_bytes: unknown;
  active_tasks: number;
  agents: number;
}

export async function currentUsage(db: Db): Promise<UsageRow | undefined> {
  const [row] = await db.query<UsageRow>(`select * from app.current_account_usage()`);
  return row;
}

/** RULE-179: rows only when the use of the account passed a mark (80 or 100 %) just now; one row for each person to tell. */
export async function noteStorageUse(db: Db): Promise<{ level: 80 | 100; user_id: string }[]> {
  return db.query(`select level, user_id from app.note_storage_use()`);
}

/** Returns false when nothing changed (the same name). */
export async function renameAccount(db: Db, accountId: string, name: string): Promise<boolean> {
  const rows = await db.query(
    `update public.account set name = $2 where id = $1 and name is distinct from $2 returning id`,
    [accountId, name],
  );
  return rows.length > 0;
}

// --- CR-020 C7: delete and restore (ADR-032 §5, §7) ---------------------------------------------------------

export interface PersonRow {
  user_id: string;
  email: string;
  role: 'owner' | 'admin' | 'member';
}

/** Everybody in the open account. */
export async function activePeople(db: Db): Promise<PersonRow[]> {
  return db.query<PersonRow>(
    `select m.user_id, u.email, m.role from public.membership m join public.app_user u on u.id = m.user_id
     where m.state = 'active' order by m.joined_at, m.user_id`,
  );
}

/** The last moment to restore; null when the account is gone at once. */
export async function deleteAccount(db: Db, sessionId: string, now: Date): Promise<Date | null> {
  const [row] = await db.query<{ until: Date | null }>(`select app.delete_account($1, $2) as until`, [
    sessionId,
    now,
  ]);
  return row?.until ? new Date(row.until) : null;
}

export async function restoreAccount(db: Db, now: Date): Promise<void> {
  await db.query(`select app.restore_account($1)`, [now]);
}

/** Login connection. */
export async function deleteLogin(db: Db, userId: string, now: Date): Promise<Date> {
  const { until } = one(
    await db.query<{ until: Date }>(`select app.delete_login($1, $2) as until`, [userId, now]),
  );
  return new Date(until);
}

export async function restoreLogin(db: Db, userId: string, now: Date): Promise<void> {
  await db.query(`select app.restore_login($1, $2)`, [userId, now]);
}
