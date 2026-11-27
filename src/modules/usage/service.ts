import type { Db } from '@/lib/db/types';
import { toNumber } from '@/lib/db/types';
import type { Clock } from '@/lib/time/clock';
import { localMonthStart } from '@/lib/time/local';
import type { Notify } from '@/modules/notifications';

import * as repo from './repo';

/** ADR-009: free monthly allowance per search service (Tavily 1,000 credits; Brave ≈ 1,000 requests). */
export const WEB_SEARCH_MONTHLY_QUOTA = 1_000;
/** RULE-054 thresholds (percent of the monthly budget). */
export const BUDGET_THRESHOLDS = [80, 100] as const;

/** `YYYY-MM-01` of the owner's local month (TD-019); the web search quota month stays UTC (provider quota). */
export function usageMonth(now: Date, zone = 'UTC'): string {
  return localMonthStart(now, zone);
}

const tokensFormat = new Intl.NumberFormat('en-US');

/** RULE-057: Western digits in both languages. */
export function formatAmount(unit: 'usd' | 'tokens', value: number): string {
  return unit === 'usd' ? `US$${(value / 1_000_000).toFixed(2)}` : `${tokensFormat.format(value)} tokens`;
}

/**
 * Usage alerts (RULE-054, TD-025): AI budget alerts at 80 % and 100 % (once per threshold and month), the hard
 * stop that pauses scheduled AI work (used by the scheduler and the daily report, slice 7), and the 80 % web
 * search quota alert. Alerts are system notifications on the owner's chosen channels.
 */
export class UsageAlerts {
  constructor(private readonly deps: { db: Db; clock: Clock; notify: Notify }) {}

  private async used(accountId: string): Promise<{
    unit: 'usd' | 'tokens';
    amount: number;
    used: number;
    hardStop: boolean;
  } | null> {
    const { db, clock } = this.deps;
    const settings = await repo.budget(db, accountId);
    if (!settings?.budget_unit || settings.budget_amount === null || settings.budget_amount === undefined) {
      return null;
    }
    const zone = await repo.timeZone(db, accountId);
    const usage = await repo.monthUsage(db, accountId, usageMonth(clock.now(), zone));
    return {
      unit: settings.budget_unit,
      amount: toNumber(settings.budget_amount),
      used: settings.budget_unit === 'usd' ? usage.micros : usage.tokens,
      hardStop: settings.budget_hard_stop,
    };
  }

  /** After each metered AI call (ModelGateway). TC-020: 15.99 of 20 → nothing; 16.00 → 80 %; 20.00 → 100 %. */
  async afterAiUsage(accountId: string): Promise<void> {
    const { db, clock, notify } = this.deps;
    const state = await this.used(accountId);
    if (!state) return;
    const now = clock.now();
    const month = usageMonth(now, await repo.timeZone(db, accountId));
    for (const threshold of BUDGET_THRESHOLDS) {
      // Integer comparison: used / amount ≥ threshold %.
      if (state.used * 100 < state.amount * threshold) continue;
      if (!(await repo.recordBudgetAlert(db, accountId, month, threshold, now))) continue;
      await notify({
        accountId,
        type: 'system_alert',
        template: threshold === 80 ? 'budget80' : state.hardStop ? 'budget100HardStop' : 'budget100',
        params: {
          spent: formatAmount(state.unit, state.used),
          budget: formatAmount(state.unit, state.amount),
        },
        link: '/settings',
        dedupeKey: `budget:${month}:${threshold}`,
      });
    }
  }

  /**
   * RULE-054 / EC-049: true when the hard stop is on and this month's budget is reached. Scheduled tasks and
   * the daily report AI summary skip (slice 7); reminders never pause. Raising the budget lifts it at once.
   */
  async hardStopActive(accountId: string): Promise<boolean> {
    const state = await this.used(accountId);
    return state !== null && state.hardStop && state.used >= state.amount;
  }

  /** TD-025 (ADR-009): alert once per month and service at 80 % of its free quota. */
  async afterWebLookup(accountId: string, provider: string): Promise<void> {
    const { db, clock, notify } = this.deps;
    const month = usageMonth(clock.now());
    const used = await repo.webLookups(db, accountId, month, provider);
    if (used * 100 < WEB_SEARCH_MONTHLY_QUOTA * 80) return;
    await notify({
      accountId,
      type: 'system_alert',
      template: 'webQuota80',
      params: { provider: provider === 'tavily' ? 'Tavily' : 'Brave', used, quota: WEB_SEARCH_MONTHLY_QUOTA },
      dedupeKey: `web_quota:${month}:${provider}`,
    });
  }
}
