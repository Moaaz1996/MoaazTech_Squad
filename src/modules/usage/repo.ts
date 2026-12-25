import { toNumber, type Db } from '@/lib/db/types';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';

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

/** A month's AI use: cost in USD micro-units and tokens (the owner's local month, TD-019). */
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

export async function timeZone(db: Db, accountId: string): Promise<string> {
  const [row] = await db.query<{ time_zone: string }>(
    `select time_zone from public.owner_settings where account_id = $1`,
    [accountId],
  );
  return row?.time_zone ?? DEFAULT_TIME_ZONE;
}

// --- Dashboard (API-024, FR-052) ---------------------------------------------------------------------------

export interface Totals {
  micros: number;
  tokensIn: number;
  tokensOut: number;
  audioSeconds: number;
}

const TOTALS = `coalesce(sum(cost_micros_usd), 0) as micros, coalesce(sum(tokens_in), 0) as tokens_in,
  coalesce(sum(tokens_out), 0) as tokens_out, coalesce(sum(audio_seconds), 0) as audio_seconds`;

type TotalsRow = { micros: unknown; tokens_in: unknown; tokens_out: unknown; audio_seconds: unknown };

function totals(row: TotalsRow | undefined): Totals {
  return {
    micros: toNumber(row?.micros ?? 0),
    tokensIn: toNumber(row?.tokens_in ?? 0),
    tokensOut: toNumber(row?.tokens_out ?? 0),
    audioSeconds: toNumber(row?.audio_seconds ?? 0),
  };
}

export async function monthTotals(db: Db, accountId: string, month: string): Promise<Totals> {
  const [row] = await db.query<TotalsRow>(
    `select ${TOTALS} from public.ai_usage where account_id = $1 and usage_month = $2::date`,
    [accountId, month],
  );
  return totals(row);
}

export async function totalsByAgent(
  db: Db,
  accountId: string,
  month: string,
): Promise<(Totals & { agentId: string })[]> {
  const rows = await db.query<TotalsRow & { agent_id: string }>(
    `select agent_id, ${TOTALS} from public.ai_usage
     where account_id = $1 and usage_month = $2::date and agent_id is not null group by agent_id`,
    [accountId, month],
  );
  return rows.map((r) => ({ agentId: r.agent_id, ...totals(r) }));
}

export async function totalsByModel(
  db: Db,
  accountId: string,
  month: string,
): Promise<(Totals & { modelId: string })[]> {
  const rows = await db.query<TotalsRow & { model_id: string }>(
    `select model_id, ${TOTALS} from public.ai_usage
     where account_id = $1 and usage_month = $2::date group by model_id order by sum(cost_micros_usd) desc, model_id`,
    [accountId, month],
  );
  return rows.map((r) => ({ modelId: r.model_id, ...totals(r) }));
}

/**
 * Usage of the month per local date in `zone`, oldest first: at most ~31 rows, grouped in SQL (DEF-003; it
 * used to load every row of the month).
 */
export async function totalsByLocalDay(
  db: Db,
  accountId: string,
  month: string,
  zone: string,
  filters: { agentId?: string; modelId?: string } = {},
): Promise<(Totals & { date: string })[]> {
  // CR-012 (FR-105, D-10): optional agent and model filters (parameterised; null = no filter).
  const rows = await db.query<TotalsRow & { day: string }>(
    `select to_char((created_at at time zone $3)::date, 'YYYY-MM-DD') as day, ${TOTALS} from public.ai_usage
     where account_id = $1 and usage_month = $2::date
       and ($4::uuid is null or agent_id = $4::uuid) and ($5::text is null or model_id = $5::text)
     group by 1 order by 1`,
    [accountId, month, zone, filters.agentId ?? null, filters.modelId ?? null],
  );
  return rows.map((r) => ({ date: r.day, ...totals(r) }));
}

export interface AgentActivity {
  agentId: string;
  messages: number;
  good: number;
  corrected: number;
}

/** Agent replies written in [start, end) and their ratings (slice 4 ratings; counts only, NFR-008). */
export async function agentActivity(
  db: Db,
  accountId: string,
  start: Date,
  end: Date,
): Promise<AgentActivity[]> {
  const rows = await db.query<{ agent_id: string; messages: unknown; good: unknown; corrected: unknown }>(
    `select m.agent_id, count(*) as messages,
       count(*) filter (where r.rating = 'good') as good,
       count(*) filter (where r.rating = 'needs_correction') as corrected
     from public.message m
     left join public.answer_rating r on r.message_id = m.id
     where m.account_id = $1 and m.author_type = 'agent' and m.agent_id is not null
       and m.created_at >= $2 and m.created_at < $3
     group by m.agent_id`,
    [accountId, start, end],
  );
  return rows.map((r) => ({
    agentId: r.agent_id,
    messages: toNumber(r.messages),
    good: toNumber(r.good),
    corrected: toNumber(r.corrected),
  }));
}

/** Times of the owner's messages (web and Telegram) in [start, end): a day with one counts as a day used. */
export async function ownerMessageTimes(db: Db, accountId: string, start: Date, end: Date): Promise<Date[]> {
  const rows = await db.query<{ created_at: Date }>(
    `select created_at from public.message
     where account_id = $1 and author_type = 'owner' and created_at >= $2 and created_at < $3`,
    [accountId, start, end],
  );
  return rows.map((r) => new Date(r.created_at));
}

/** Proposals accepted into the Knowledge Base in [start, end) (FR-052 "KB items promoted"). */
export async function promoted(db: Db, accountId: string, start: Date, end: Date): Promise<number> {
  const [row] = await db.query<{ n: unknown }>(
    `select count(*) as n from public.proposal
     where account_id = $1 and kind = 'kb_item' and status = 'accepted' and decided_at >= $2 and decided_at < $3`,
    [accountId, start, end],
  );
  return toNumber(row?.n ?? 0);
}

export async function searchLookups(db: Db, accountId: string, month: string): Promise<number> {
  const [row] = await db.query<{ n: unknown }>(
    `select coalesce(sum(lookups), 0) as n from ops.web_search_usage where account_id = $1 and usage_month = $2::date`,
    [accountId, month],
  );
  return toNumber(row?.n ?? 0);
}

/** CR-012 (API-024 `agentId`): true when the agent belongs to the account. */
export async function agentExists(db: Db, accountId: string, agentId: string): Promise<boolean> {
  const rows = await db.query(`select 1 from public.agent where account_id = $1 and id = $2`, [
    accountId,
    agentId,
  ]);
  return rows.length > 0;
}

export async function agentNames(
  db: Db,
  accountId: string,
): Promise<{ id: string; name_en: string; name_ar: string }[]> {
  return db.query(
    `select id, name_en, name_ar from public.agent where account_id = $1 order by is_builtin desc, created_at, name_en`,
    [accountId],
  );
}

// --- Price table (API-025) ---------------------------------------------------------------------------------

export interface PriceRow {
  connection_id: string | null;
  model_id: string;
  input_micros_per_mtok: unknown;
  output_micros_per_mtok: unknown;
  micros_per_audio_minute: unknown;
}

export async function prices(db: Db, accountId: string): Promise<PriceRow[]> {
  return db.query<PriceRow>(
    `select connection_id, model_id, input_micros_per_mtok, output_micros_per_mtok, micros_per_audio_minute
     from ops.model_price where account_id = $1 order by model_id, connection_id nulls first`,
    [accountId],
  );
}

export async function connectionIds(db: Db, accountId: string): Promise<string[]> {
  const rows = await db.query<{ id: string }>(`select id from public.ai_connection where account_id = $1`, [
    accountId,
  ]);
  return rows.map((r) => r.id);
}

export async function replacePrices(
  db: Db,
  accountId: string,
  items: {
    connectionId: string | null;
    modelId: string;
    input: number;
    output: number;
    audioMinute: number | null;
  }[],
  now: Date,
): Promise<void> {
  await db.query(`delete from ops.model_price where account_id = $1`, [accountId]);
  for (const item of items) {
    await db.query(
      `insert into ops.model_price (account_id, connection_id, model_id, input_micros_per_mtok,
         output_micros_per_mtok, micros_per_audio_minute, updated_at)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [accountId, item.connectionId, item.modelId, item.input, item.output, item.audioMinute, now],
    );
  }
}

export interface SearchUsageRow {
  period_start: string;
  platform_used: number;
  platform_limit: number;
  limit_reached_at: Date | string | null;
}

/** API-210: the searches the AI provider made for the account this month. */
export async function providerSearches(db: Db, now: Date): Promise<number> {
  const [row] = await db.query<{ used: number }>(`select app.current_provider_searches($1) as used`, [now]);
  return row?.used ?? 0;
}

/** API-210 (RULE-131): this month's platform searches of the account; undefined for a member of a team. */
export async function searchUsage(db: Db, now: Date): Promise<SearchUsageRow | undefined> {
  const [row] = await db.query<SearchUsageRow>(
    `select u.period_start::text as period_start, u.platform_used, u.platform_limit, u.limit_reached_at
     from app.current_search_usage($1) u`,
    [now],
  );
  return row;
}
