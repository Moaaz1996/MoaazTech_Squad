import { toNumber, type GlobalDb } from '@/lib/db/types';
import { logger } from '@/lib/logger';
import type { PublicPlan } from '@/lib/public-plan';

interface PlanRow {
  kind: PublicPlan['kind'];
  account_type: PublicPlan['accountType'];
  name_en: string;
  name_ar: string;
  trial_days: number | null;
  seat_limit: number;
  agent_limit: number;
  search_limit: number;
  task_limit: number;
  storage_bytes: unknown;
  agents: PublicPlan['agents'];
  prices: PublicPlan['prices'];
}

/** CR-033 (RULE-167): the plans of the price page; null when they cannot be read, so the page never fails (EC-338). */
export async function publicPlans(db: GlobalDb): Promise<PublicPlan[] | null> {
  try {
    const rows = await db.query<PlanRow>(`select * from app.public_plans()`);
    return rows.map((p) => ({
      kind: p.kind,
      accountType: p.account_type,
      nameEn: p.name_en,
      nameAr: p.name_ar,
      trialDays: p.trial_days,
      seatLimit: p.seat_limit,
      agentLimit: p.agent_limit,
      searchLimit: p.search_limit,
      taskLimit: p.task_limit,
      storageBytes: toNumber(p.storage_bytes),
      agents: p.agents,
      prices: p.prices,
    }));
  } catch (error) {
    logger.error({ event: 'prices.read_failed', errorType: (error as Error).name });
    return null;
  }
}
