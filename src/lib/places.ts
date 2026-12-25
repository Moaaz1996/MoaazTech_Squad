import { toNumber } from './db/types';
import type { Locale } from './i18n/config';

/** CR-021 (RULE-139): one place of an organization, as `app.places_of()` answers it. Numbers only. */
export interface PlaceRow {
  id: string;
  member_plan_id: string;
  plan_name_en: string;
  plan_name_ar: string;
  state: 'free' | 'invited' | 'member';
  user_id: string | null;
  invitation_id: string | null;
  token_limit: string | number | null;
  plan_token_limit: string | number | null;
  platform_search_monthly_limit: number;
  active_task_limit: number;
  tokens: string | number;
  platform_searches: number;
  active_tasks: number;
}

const count = (value: string | number | null) => (value === null ? null : toNumber(value));

/** API `Place`. */
export function placeOf(row: PlaceRow, locale: Locale) {
  return {
    id: row.id,
    memberPlanId: row.member_plan_id,
    planName: locale === 'ar' ? row.plan_name_ar : row.plan_name_en,
    state: row.state,
    userId: row.user_id,
    invitationId: row.invitation_id,
    tokenLimit: count(row.token_limit),
    limits: {
      monthlyTokenLimit: count(row.plan_token_limit),
      platformSearchMonthlyLimit: row.platform_search_monthly_limit,
      activeTaskLimit: row.active_task_limit,
    },
    used: {
      tokens: toNumber(row.tokens),
      platformSearches: row.platform_searches,
      activeTasks: row.active_tasks,
    },
  };
}
export type PlaceApi = ReturnType<typeof placeOf>;
