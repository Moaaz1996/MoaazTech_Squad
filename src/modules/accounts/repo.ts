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
