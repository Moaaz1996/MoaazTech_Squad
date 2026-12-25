import { one, type SystemDb } from '@/lib/db/types';
import type { DailySummaryFacts, DailySummaryTopic } from '@/modules/staff';

/** A day whose summary this tick has taken; no other tick gets it. */
export interface DueDailySummary {
  day: string;
  recipient: string;
  language: 'en' | 'ar';
  topics: DailySummaryTopic[];
  covered_from: Date;
  covered_to: Date;
}

/** SEC-079 (DEV-261): the daily summary for the platform owner, when it is due. */
export async function claimDailySummary(db: SystemDb, now: Date): Promise<DueDailySummary | null> {
  const [due] = await db.query<DueDailySummary>(
    `select day::text, recipient, language, topics, covered_from, covered_to from platform.claim_daily_summary($1)`,
    [now],
  );
  return due ?? null;
}

export async function dailySummaryFacts(db: SystemDb, due: DueDailySummary): Promise<DailySummaryFacts> {
  const rows = await db.query<{ facts: DailySummaryFacts }>(
    `select platform.daily_summary($1, $2, $3::text[]) as facts`,
    [due.covered_from, due.covered_to, due.topics],
  );
  return one(rows).facts;
}

/** `done`: sent, or there was no news. Otherwise the day is tried again after 15 minutes. */
export async function endDailySummary(db: SystemDb, due: DueDailySummary, done: boolean): Promise<void> {
  await db.query(`select platform.end_daily_summary($1, $2, $3)`, [due.day, due.covered_to, done]);
}
