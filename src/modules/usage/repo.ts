import { toNumber, type Db } from '@/lib/db/types';

export interface BudgetRow {
  budget_unit: 'usd' | 'tokens' | null;
  budget_amount: unknown;
  budget_hard_stop: boolean;
}

export async function budget(db: Db, accountId: string): Promise<BudgetRow | undefined> {
  const [row] = await db.query<BudgetRow>(
    `select budget_unit, budget_amount, budget_hard_stop from public.owner_settings where account_id = $1`,
    [accountId],
  );
  return row;
}

/** This month's AI use: cost in USD micro-units and tokens (TD-019: UTC month until slice 9). */
export async function monthUsage(
  db: Db,
  accountId: string,
  month: string,
): Promise<{ micros: number; tokens: number }> {
  const [row] = await db.query<{ micros: unknown; tokens: unknown }>(
    `select coalesce(sum(cost_micros_usd), 0) as micros, coalesce(sum(tokens_in + tokens_out), 0) as tokens
     from public.ai_usage where account_id = $1 and usage_month = $2::date`,
    [accountId, month],
  );
  return { micros: toNumber(row?.micros ?? 0), tokens: toNumber(row?.tokens ?? 0) };
}

/** RULE-054: one alert per threshold per month (`budget_alert` primary key); true when this call recorded it. */
export async function recordBudgetAlert(
  db: Db,
  accountId: string,
  month: string,
  threshold: 80 | 100,
  now: Date,
): Promise<boolean> {
  const rows = await db.query(
    `insert into public.budget_alert (account_id, usage_month, threshold, sent_at) values ($1, $2::date, $3, $4)
     on conflict do nothing returning threshold`,
    [accountId, month, threshold, now],
  );
  return rows.length > 0;
}

export async function webLookups(
  db: Db,
  accountId: string,
  month: string,
  provider: string,
): Promise<number> {
  const [row] = await db.query<{ lookups: unknown }>(
    `select lookups from ops.web_search_usage where account_id = $1 and usage_month = $2::date and provider = $3`,
    [accountId, month, provider],
  );
  return row ? toNumber(row.lookups) : 0;
}
