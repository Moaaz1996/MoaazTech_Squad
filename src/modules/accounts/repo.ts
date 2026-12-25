import type { Db } from '@/lib/db/types';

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

/** Returns false when nothing changed (the same name). */
export async function renameAccount(db: Db, accountId: string, name: string): Promise<boolean> {
  const rows = await db.query(
    `update public.account set name = $2 where id = $1 and name is distinct from $2 returning id`,
    [accountId, name],
  );
  return rows.length > 0;
}
