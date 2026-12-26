import type { Db } from '@/lib/db/types';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';
import { localMonthStart } from '@/lib/time/local';

/**
 * `ai_usage` rows (FR-056, RULE-054): one per provider response that produced tokens, and one per transcription
 * with its audio seconds (TD-033). The usage month is the owner's local month (TD-019), so a budget resets at
 * midnight on the 1st in the owner's time zone. Rows hold counts and ids only, never content (NFR-008).
 */
export interface UsageRow {
  accountId: string;
  agentId: string | null;
  /** Null for a connection of the platform (ADR-045 §4). */
  connectionId: string | null;
  jobKind: string;
  modelId: string;
  tokensIn: number;
  tokensOut: number;
  audioSeconds: number;
  costMicros: number;
  now: Date;
}

export async function ownerTimeZone(db: Db, accountId: string): Promise<string> {
  const [row] = await db.query<{ time_zone: string }>(
    `select time_zone from public.owner_settings where account_id = $1`,
    [accountId],
  );
  return row?.time_zone ?? DEFAULT_TIME_ZONE;
}

export async function insertUsage(db: Db, u: UsageRow): Promise<void> {
  const month = localMonthStart(u.now, await ownerTimeZone(db, u.accountId));
  await db.transaction(async (tx) => {
    await tx.query(
      `insert into public.ai_usage (account_id, agent_id, connection_id, job_kind, model_id, tokens_in, tokens_out,
       audio_seconds, cost_micros_usd, usage_month, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11)`,
      [
        u.accountId,
        u.agentId,
        u.connectionId,
        u.jobKind,
        u.modelId,
        u.tokensIn,
        u.tokensOut,
        u.audioSeconds,
        u.costMicros,
        month,
        u.now,
      ],
    );
    await tx.query(`select app.count_place_tokens($1, $2)`, [u.tokensIn + u.tokensOut, u.now]);
  });
}

/** RULE-139: the monthly tokens of the plan, or of the member's place in an organization, are used. */
export async function monthlyTokensUsedUp(db: Db, now: Date): Promise<boolean> {
  const [row] = await db.query<{ used_up: boolean }>(
    `select coalesce(used >= token_limit, false) as used_up from app.current_token_use($1)`,
    [now],
  );
  return row?.used_up ?? false;
}

/** TD-033: price of a speech model per audio minute (connection-specific first), in USD micro-units. */
export async function audioMinutePrice(
  db: Db,
  accountId: string,
  connectionId: string | null,
  modelId: string,
): Promise<number> {
  const [row] = await db.query<{ p: string | number | null }>(
    `select micros_per_audio_minute as p from ops.model_price
     where account_id = $1 and model_id = $3 and (connection_id = $2 or connection_id is null)
     order by connection_id nulls last limit 1`,
    [accountId, connectionId, modelId],
  );
  return row?.p === null || row?.p === undefined ? 0 : Number(row.p);
}
