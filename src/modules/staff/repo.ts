import { one, type Db, type StaffDb } from '@/lib/db/types';
import type { GivenPeriod } from '@/lib/price';
import type { PlaceRow } from '@/lib/places';

import type { DailySummaryTopic } from './daily-summary';
import type { AppName } from './schemas';

/** SQL of the staff pages: only the views and functions of `staff_view` (metadata, RULE-116; ADR-027 §2). */
export interface AccountRow {
  account_id: string;
  type: 'individual' | 'organization';
  name: string | null;
  region: 'eu';
  state: 'read_only' | 'active' | 'deactivated' | 'deleting';
  created_at: Date;
  activated_at: Date | null;
  delete_after: Date | null;
  owner_user_id: string | null;
  owner_email: string | null;
  plan_id: string | null;
  plan_name_en: string | null;
  plan_name_ar: string | null;
  subscription_status: 'none' | 'trial' | 'active' | 'expired' | 'cancelled';
  subscription_live: boolean;
  subscription_starts_at: Date | null;
  subscription_ends_at: Date | null;
  billing_period: GivenPeriod | null;
  list_price_minor: unknown;
  discount_percent: number | null;
  price_minor: unknown;
}

const ACCOUNT = `account_id, type, name, region, state, created_at, activated_at, delete_after, owner_user_id, owner_email,
  plan_id, plan_name_en, plan_name_ar, subscription_status, subscription_live, subscription_starts_at, subscription_ends_at,
  billing_period, list_price_minor, discount_percent, price_minor`;
/** Accounts that wait for their first activation come first (RULE-120). */
const WAITING = `(state = 'read_only' and activated_at is null)`;

export interface AccountFilter {
  q: string | null;
  state: string | null;
  type: string | null;
  after: { waiting: boolean; createdAt: string; id: string } | null;
  offset: number;
  limit: number;
}

/** Names for a list that holds only ids: the organization's name, else the owner's address. */
export function accountNames(
  db: StaffDb,
  ids: readonly string[],
): Promise<{ account_id: string; name: string | null }[]> {
  return db.query<{ account_id: string; name: string | null }>(
    `select account_id, coalesce(name, owner_email) as name from staff_view.account_summary
     where account_id = any ($1::uuid[])`,
    [ids],
  );
}

/** The addresses of members for a list that holds only ids. */
export function memberNames(
  db: StaffDb,
  accountId: string,
  ids: readonly string[],
): Promise<{ user_id: string; email: string }[]> {
  return db.query<{ user_id: string; email: string }>(
    `select user_id, email from staff_view.member_list where account_id = $1 and user_id = any ($2::uuid[])`,
    [accountId, ids],
  );
}

const likePattern = (text: string) => `%${text.replace(/[\\%_]/gu, '\\$&')}%`;

const ACCOUNT_MATCHES = `($1::text is null or state = $1) and ($2::text is null or type = $2)
       and ($3::text is null or account_id::text = lower($4) or name ilike $3 or owner_email ilike $3)`;
const matching = (f: Pick<AccountFilter, 'q' | 'state' | 'type'>) => [
  f.state,
  f.type,
  f.q ? likePattern(f.q) : null,
  f.q,
];

export async function listAccounts(
  db: StaffDb,
  f: AccountFilter,
): Promise<(AccountRow & { waiting: boolean; position: string })[]> {
  return db.query(
    `select ${ACCOUNT}, ${WAITING} as waiting, created_at::text as position
     from staff_view.account_summary
     where ${ACCOUNT_MATCHES}
       and ($5::boolean is null or (${WAITING}, created_at, account_id) < ($5::boolean, $6::timestamptz, $7::uuid))
     order by ${WAITING} desc, created_at desc, account_id desc
     limit $8 offset $9`,
    [
      ...matching(f),
      f.after?.waiting ?? null,
      f.after?.createdAt ?? null,
      f.after?.id ?? null,
      f.limit,
      f.offset,
    ],
  );
}

export async function countAccounts(
  db: StaffDb,
  f: Pick<AccountFilter, 'q' | 'state' | 'type'>,
): Promise<number> {
  return one(
    await db.query<{ n: number }>(
      `select count(*)::int as n from staff_view.account_summary where ${ACCOUNT_MATCHES}`,
      matching(f),
    ),
  ).n;
}

export async function countWaiting(db: StaffDb): Promise<number> {
  return one(
    await db.query<{ n: number }>(
      `select count(*)::int as n from staff_view.account_summary where ${WAITING}`,
    ),
  ).n;
}

export interface NumbersRow {
  members: number;
  open_invitations: number;
  messages_30d: number;
  ai_tokens_30d: unknown;
  ai_cost_micros_usd_30d: unknown;
  storage_bytes: unknown;
  files: number;
  agents: number;
  active_tasks: number;
  ai_provider: string | null;
  ai_status: 'none' | 'ok' | 'failing';
  seat_limit: number;
  enabled_agent_limit: number;
  invitations_per_day: number;
  storage_quota_bytes: unknown;
  active_task_limit: number;
  platform_search_monthly_limit: number;
}

export async function findAccount(
  db: StaffDb,
  accountId: string,
): Promise<{ account: AccountRow; numbers: NumbersRow } | undefined> {
  const [account] = await db.query<AccountRow>(
    `select ${ACCOUNT} from staff_view.account_summary where account_id = $1`,
    [accountId],
  );
  const [numbers] = await db.query<NumbersRow>(
    `select * from staff_view.account_numbers where account_id = $1`,
    [accountId],
  );
  return account && numbers && { account, numbers };
}

export interface MemberRow {
  user_id: string;
  email: string;
  display_name: string | null;
  role: 'owner' | 'admin' | 'member';
  state: 'active' | 'removed' | 'left';
  position: string;
  last_sign_in_at: Date | null;
  totp_enabled: boolean | null;
}

export async function listMembers(
  db: StaffDb,
  accountId: string,
  after: { joinedAt: string; userId: string } | null,
  limit: number,
  offset = 0,
): Promise<MemberRow[]> {
  return db.query<MemberRow>(
    `select user_id, email, display_name, role, state, joined_at::text as position, last_sign_in_at, totp_enabled
     from staff_view.member_list
     where account_id = $1 and ($2::timestamptz is null or (joined_at, user_id) > ($2::timestamptz, $3::uuid))
     order by joined_at, user_id limit $4 offset $5`,
    [accountId, after?.joinedAt ?? null, after?.userId ?? null, limit, offset],
  );
}

export async function countMembers(db: StaffDb, accountId: string): Promise<number> {
  return one(
    await db.query<{ n: number }>(
      `select count(*)::int as n from staff_view.member_list where account_id = $1`,
      [accountId],
    ),
  ).n;
}

/** RULE-160: the days are `YYYY-MM-DD` in Riyadh. */
export interface Discount {
  percent: number;
  startsOn: string;
  endsOn: string;
}
export interface PlanDiscount extends Discount {
  appliesTo: 'month' | 'year' | 'both';
}
/** `platform.price_now`: what a plan costs now, in US cents. `discountPercent` is 0 without a discount. */
export interface PriceNow {
  planId: string;
  period: 'month' | 'year';
  listPriceMinor: number;
  discountPercent: number;
  discountSource: 'plan' | 'account' | null;
  discountEndsOn: string | null;
  priceMinor: number;
}

export interface PlanRow {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  kind: 'trial' | 'paid' | 'internal';
  account_type: 'individual' | 'organization';
  trial_days: number | null;
  is_default_trial: boolean;
  seat_limit: number;
  enabled_agent_limit: number;
  invitations_per_day: number;
  storage_quota_bytes: unknown;
  active_task_limit: number;
  platform_search_monthly_limit: number;
  monthly_token_limit: string | number | null;
  account_count: number;
  all_agents: boolean;
  agent_ids: string[];
  app_files_calendars: boolean;
  app_mail: boolean;
  prices: { month: number | null; year: number | null };
  discount: PlanDiscount | null;
  prices_now: PriceNow[];
  archived_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export async function listPlans(db: StaffDb, includeArchived: boolean): Promise<PlanRow[]> {
  return db.query<PlanRow>(
    `select id, code, name_en, name_ar, kind, account_type, trial_days, is_default_trial, seat_limit, enabled_agent_limit,
       invitations_per_day, storage_quota_bytes, active_task_limit, platform_search_monthly_limit, monthly_token_limit,
       account_count, all_agents, agent_ids, app_files_calendars, app_mail, prices, discount, prices_now, archived_at, created_at, updated_at
     from staff_view.plan_list where $1 or archived_at is null
     order by is_default_trial desc, kind = 'internal', account_type, code`,
    [includeArchived],
  );
}

/** API-205, API-206: a new plan (no id) or a change; keys that are missing in `values` keep their value. */
/** Without a reason (RULE-163); the audit entry has who, what and when. */
export async function savePlan(
  db: StaffDb,
  input: {
    staffId: string;
    planId: string | null;
    values: Record<string, unknown>;
    requestId: string;
  },
): Promise<string> {
  return one(
    await db.query<{ id: string }>(`select staff_view.save_plan($1, $2, $3::jsonb, null, $4) as id`, [
      input.staffId,
      input.planId,
      input.values,
      input.requestId,
    ]),
  ).id;
}

export interface AccountAgents {
  limit: number;
  chosen: { agentId: string; nameEn: string; nameAr: string; enabled: boolean; chosenAt: string }[];
  available: { agentId: string; nameEn: string; nameAr: string }[];
}

/** API-245. Agent ids are those of the catalogue. */
export async function accountAgents(
  db: StaffDb,
  staffId: string,
  accountId: string,
): Promise<AccountAgents | null> {
  return one(
    await db.query<{ agents: AccountAgents | null }>(`select staff_view.account_agents($1, $2) as agents`, [
      staffId,
      accountId,
    ]),
  ).agents;
}

export interface SwapNotice {
  user_id: string;
  old_en: string;
  old_ar: string;
  new_en: string;
  new_ar: string;
}

/** API-246: answers who is told (the owner and the admins of the account). */
export async function swapAccountAgent(
  db: StaffDb,
  input: {
    staffId: string;
    accountId: string;
    removeAgentId: string;
    addAgentId: string;
    reason: string;
    requestId: string;
  },
): Promise<SwapNotice[]> {
  return db.query<SwapNotice>(`select * from staff_view.swap_account_agent($1, $2, $3, $4, $5, $6)`, [
    input.staffId,
    input.accountId,
    input.removeAgentId,
    input.addAgentId,
    input.reason,
    input.requestId,
  ]);
}

/** The audit entry, committed before the caller reads anything. False: there is no such account. */
export type ViewAction =
  'account.view' | 'members.view' | 'account.agents_view' | 'agent_usage.view' | 'errors.view';
export async function recordView(
  db: StaffDb,
  staffId: string,
  action: ViewAction,
  accountId: string,
  requestId: string,
): Promise<boolean> {
  return one(
    await db.query<{ found: boolean }>(`select staff_view.record_view($1, $2, $3, $4) as found`, [
      staffId,
      action,
      accountId,
      requestId,
    ]),
  ).found;
}

export interface StateChangeRow {
  owner_user_id: string | null;
  previous_state: AccountRow['state'];
  plan_started: boolean;
  trial_ends_at: Date | null;
}

export async function setAccountState(
  db: Db,
  input: {
    staffId: string;
    accountId: string;
    state: string;
    planId: string | null;
    period: string | null;
    expectedPriceMinor: number | null;
    reason: string;
    requestId: string;
  },
): Promise<StateChangeRow> {
  return one(
    await db.query<StateChangeRow>(
      `select * from staff_view.set_account_state($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        input.staffId,
        input.accountId,
        input.state,
        input.planId,
        input.reason,
        input.requestId,
        input.period,
        input.expectedPriceMinor,
      ],
    ),
  );
}

export interface PlatformSettingRow {
  automatic_trial_start: boolean;
  automatic_trials_per_day: number;
  automatic_trials_today: number;
  summary_enabled: boolean;
  summary_time: string;
  summary_topics: DailySummaryTopic[];
  summary_language: 'en' | 'ar';
  contact_email: string | null;
  teams_channel: boolean;
  apps_open: AppName[];
}

export async function platformSetting(db: StaffDb): Promise<PlatformSettingRow> {
  return one(await db.query<PlatformSettingRow>(`select * from staff_view.platform_setting`));
}

/** A missing value stays as it is. */
export async function setPlatformSetting(
  db: Db,
  input: {
    staffId: string;
    automaticTrialStart?: boolean;
    automaticTrialsPerDay?: number;
    reason: string;
    requestId: string;
  },
): Promise<void> {
  await db.query(`select staff_view.set_platform_setting($1, $2, $3, $4, $5)`, [
    input.staffId,
    input.automaticTrialStart ?? null,
    input.automaticTrialsPerDay ?? null,
    input.reason,
    input.requestId,
  ]);
}

export async function setDailySummary(
  db: Db,
  input: {
    staffId: string;
    enabled: boolean;
    time: string;
    topics: DailySummaryTopic[];
    language: string;
    reason: string;
    requestId: string;
  },
): Promise<void> {
  await db.query(`select staff_view.set_daily_summary($1, $2, $3, $4::text[], $5, $6, $7)`, [
    input.staffId,
    input.enabled,
    input.time,
    input.topics,
    input.language,
    input.reason,
    input.requestId,
  ]);
}

/** CR-031 (RULE-162): null takes the address away. */
export async function setContactEmail(
  db: Db,
  input: { staffId: string; email: string | null; requestId: string },
): Promise<void> {
  await db.query(`select staff_view.set_contact_email($1, $2, $3)`, [
    input.staffId,
    input.email,
    input.requestId,
  ]);
}

/** CR-036 (RULE-173): opens or closes Microsoft Teams for everybody. */
export async function setTeamsChannel(
  db: Db,
  input: { staffId: string; open: boolean; requestId: string },
): Promise<void> {
  await db.query(`select staff_view.set_teams_channel($1, $2, $3)`, [
    input.staffId,
    input.open,
    input.requestId,
  ]);
}

/** CR-035 (RULE-155): the apps that customers may connect. */
export async function setAppsOpen(
  db: Db,
  input: { staffId: string; apps: AppName[]; requestId: string },
): Promise<void> {
  await db.query(`select staff_view.set_apps_open($1, $2::text[], $3)`, [
    input.staffId,
    input.apps,
    input.requestId,
  ]);
}

/** RULE-154: totals only. */
export async function appUse(db: StaffDb): Promise<{ app: AppName; accounts: number }[]> {
  return db.query(`select app, accounts from staff_view.app_use order by app`);
}

export interface AccountTotals {
  users: number;
  newUsersToday: number;
  activePersonal: number;
  activeTeams: number;
  runningTrials: number;
  trialsEndingSoon: number;
  newUsersByDay: { day: string; count: number }[];
}
export interface AnswerTotals {
  today: number;
  last30Days: number;
  /** Agents open to all, the most used first; one for chosen accounts only is not named (EC-266). */
  agents: { catalogueAgentId: string; nameEn: string; nameAr: string; count: number }[];
}
export interface AttentionTotals {
  accountsWaiting: number;
  trialsEnding: number;
  platformAiNotWorking: number;
  noDefaultTrialPlan: number;
  draftsWaiting: number;
  plansWithoutAgents: number;
}
export interface Totals {
  accounts: AccountTotals;
  answers: AnswerTotals;
  failures: { failedAnswers24h: number };
  attention: AttentionTotals;
}
export type TotalsGroup = keyof Totals;

/** ADR-043 §2 (P): a group that takes longer than 3 seconds is "not available now". */
const TOTALS_TIMEOUT_MS = 3000;

/** API-233: one group of the dashboard. The database reads the staff member and the permission again. */
export async function platformTotals<G extends TotalsGroup>(
  db: StaffDb,
  staffId: string,
  group: G,
  timeZone: string,
): Promise<Totals[G] & { timeZone: string }> {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('statement_timeout', $1, true)`, [String(TOTALS_TIMEOUT_MS)]);
    const rows = await tx.query<{ totals: Totals[G] & { timeZone: string } }>(
      `select staff_view.platform_totals($1, $2, $3) as totals`,
      [staffId, group, timeZone],
    );
    return one(rows).totals;
  });
}

export interface CustomerConnectionTotals {
  accountsWithoutConnection: number;
  providers: {
    provider: string;
    accounts: number;
    working: number;
    invalid: number;
    outOfCredit: number;
  }[];
}

/** API-238 (RULE-142): counts only. */
export async function customerConnectionTotals(
  db: StaffDb,
  staffId: string,
): Promise<CustomerConnectionTotals> {
  return one(
    await db.query<{ totals: CustomerConnectionTotals }>(
      `select staff_view.ai_connection_totals($1) as totals`,
      [staffId],
    ),
  ).totals;
}

export interface ErrorLogRow {
  id: string;
  first_at: Date;
  last_at: Date;
  count: number;
  region: 'eu';
  account_id: string | null;
  user_id: string | null;
  user_email: string | null;
  action: string;
  error_code: string;
  http_status: number | null;
  reference_ids: string[];
  cursor_at: string;
}
export type ErrorLogFilter = Partial<
  Record<'reference' | 'accountId' | 'userId' | 'action' | 'code' | 'from' | 'to', string>
>;

/** API-185: newest first. A key that is missing in `filter` does not filter. */
export function errorLog(
  db: StaffDb,
  staffId: string,
  filter: ErrorLogFilter,
  after: { at: string; id: string } | null,
  limit: number,
  offset = 0,
): Promise<ErrorLogRow[]> {
  return db.query<ErrorLogRow>(
    `select * from staff_view.error_log($1, $2::jsonb, $3::timestamptz, $4, $5) offset $6`,
    [staffId, filter, after?.at ?? null, after?.id ?? null, limit + offset, offset],
  );
}

/** The functions of the database have no numbered pages: without a limit they give the whole list in its order, and this counts it. */
export async function countErrors(db: StaffDb, staffId: string, filter: ErrorLogFilter): Promise<number> {
  return one(
    await db.query<{ n: number }>(
      `select count(*)::int as n from staff_view.error_log($1, $2::jsonb, null, null, null)`,
      [staffId, filter],
    ),
  ).n;
}

export async function errorLogFilters(
  db: StaffDb,
  staffId: string,
): Promise<{ actions: string[]; codes: string[] }> {
  return one(
    await db.query<{ filters: { actions: string[]; codes: string[] } }>(
      `select staff_view.error_log_filters($1) as filters`,
      [staffId],
    ),
  ).filters;
}

export interface SearchUsageRow {
  account_id: string;
  account_type: 'individual' | 'organization';
  account_name: string | null;
  plan_name_en: string | null;
  plan_name_ar: string | null;
  platform_used: number;
  platform_limit: number;
  addon_remaining: number;
  provider_used: number;
  limit_reached_at: Date | null;
  share: number;
}
export interface SearchUsagePosition {
  s: number;
  n: number;
  a: string;
}

/** API-209: highest share of the limit first. */
export function searchUsage(
  db: StaffDb,
  staffId: string,
  month: string,
  atLeast: number | undefined,
  after: SearchUsagePosition | null,
  limit: number,
  offset = 0,
): Promise<SearchUsageRow[]> {
  return db.query<SearchUsageRow>(
    `select * from staff_view.search_usage($1, $2::date, $3, $4::jsonb, $5) offset $6`,
    [staffId, month, atLeast ?? null, after, limit + offset, offset],
  );
}

export async function countSearchUsage(
  db: StaffDb,
  staffId: string,
  month: string,
  atLeast: number | undefined,
): Promise<number> {
  return one(
    await db.query<{ n: number }>(
      `select count(*)::int as n from staff_view.search_usage($1, $2::date, $3, null, null)`,
      [staffId, month, atLeast ?? null],
    ),
  ).n;
}

export interface SearchUsageTotals {
  platform_used: unknown;
  provider_used: unknown;
  at_limit: unknown;
}
export async function searchUsageTotals(
  db: StaffDb,
  staffId: string,
  month: string,
): Promise<SearchUsageTotals> {
  return one(
    await db.query<SearchUsageTotals>(`select * from staff_view.search_usage_totals($1, $2::date)`, [
      staffId,
      month,
    ]),
  );
}

export interface AgentUsageRow {
  user_id: string;
  agent_id: string;
  name_en: string;
  name_ar: string;
  messages: number;
  ai_tokens: unknown;
  last_used_at: Date | null;
}
export interface AgentUsagePosition {
  n: number;
  u: string;
  a: string;
}

/** API-171: the most used first. */
export function agentUsage(
  db: StaffDb,
  staffId: string,
  accountId: string,
  range: { from: Date; to: Date },
  after: AgentUsagePosition | null,
  limit: number,
  offset = 0,
): Promise<AgentUsageRow[]> {
  return db.query<AgentUsageRow>(
    `select * from staff_view.agent_usage($1, $2, $3, $4, $5::jsonb, $6) offset $7`,
    [staffId, accountId, range.from, range.to, after, limit + offset, offset],
  );
}

export async function countAgentUsage(
  db: StaffDb,
  staffId: string,
  accountId: string,
  range: { from: Date; to: Date },
): Promise<number> {
  return one(
    await db.query<{ n: number }>(
      `select count(*)::int as n from staff_view.agent_usage($1, $2, $3, $4, null, null)`,
      [staffId, accountId, range.from, range.to],
    ),
  ).n;
}

// --- Limits, logins (API-173, API-178, API-179) ---------------------------------------------------------------

export type LimitName =
  'seats' | 'storageBytes' | 'activeTasks' | 'agents' | 'invitationsPerDay' | 'platformSearchesPerMonth';

export interface LimitChoices {
  /** Null: follows the plan. */
  own: Record<LimitName, number | null>;
  /** Null: the account has no plan. */
  plan: Record<LimitName, number | null>;
}

export async function accountLimits(
  db: StaffDb,
  staffId: string,
  accountId: string,
): Promise<LimitChoices | null> {
  return one(
    await db.query<{ limits: LimitChoices | null }>(`select staff_view.account_limits($1, $2) as limits`, [
      staffId,
      accountId,
    ]),
  ).limits;
}

export async function setAccountLimits(
  db: StaffDb,
  input: {
    staffId: string;
    accountId: string;
    limits: Partial<Record<LimitName, number | null | undefined>>;
    reason: string;
    requestId: string;
  },
): Promise<void> {
  await db.query(`select staff_view.set_account_limits($1, $2, $3::jsonb, $4, $5)`, [
    input.staffId,
    input.accountId,
    input.limits,
    input.reason,
    input.requestId,
  ]);
}

// --- The plan of an account and its places (API-207, API-232; CR-021) -------------------------------------------

export interface SubscriptionChangeRow {
  owner_user_id: string | null;
  plan_name_en: string;
  plan_name_ar: string;
  ends_at: Date | null;
}

export async function setSubscription(
  db: StaffDb,
  input: {
    staffId: string;
    accountId: string;
    planId: string;
    endsAt: string | null;
    period: string | null;
    expectedPriceMinor: number | null;
    reason: string;
    requestId: string;
  },
): Promise<SubscriptionChangeRow> {
  return one(
    await db.query<SubscriptionChangeRow>(
      `select * from staff_view.set_account_subscription($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        input.staffId,
        input.accountId,
        input.planId,
        input.endsAt,
        input.reason,
        input.requestId,
        input.period,
        input.expectedPriceMinor,
      ],
    ),
  );
}

/** The discount of an account and what every paid plan of its type costs this account now; null: no such account. */
export async function accountPrices(
  db: StaffDb,
  staffId: string,
  accountId: string,
): Promise<{ discount: Discount | null; prices: PriceNow[] } | null> {
  return one(
    await db.query<{ value: { discount: Discount | null; prices: PriceNow[] } | null }>(
      `select staff_view.account_prices($1, $2) as value`,
      [staffId, accountId],
    ),
  ).value;
}

/** API-248: null ends the discount. */
export async function setAccountDiscount(
  db: StaffDb,
  input: { staffId: string; accountId: string; discount: Discount | null; reason: string; requestId: string },
): Promise<void> {
  const { discount } = input;
  await db.query(`select staff_view.set_account_discount($1, $2, $3::jsonb, $4, $5)`, [
    input.staffId,
    input.accountId,
    discount && { percent: discount.percent, starts_on: discount.startsOn, ends_on: discount.endsOn },
    input.reason,
    input.requestId,
  ]);
}

// --- Add-ons (API-208; RULE-135) ----------------------------------------------------------------------------------

export interface AddOnRow {
  id: string;
  place_id: string | null;
  kind: 'searches' | 'tasks';
  quantity: number;
  remaining: number | null;
  price_amount_minor: string | number;
  price_currency: string;
  granted_at: Date;
  expires_at: Date;
}

/** The add-ons that have not ended. */
export function addOns(db: StaffDb, staffId: string, accountId: string): Promise<AddOnRow[]> {
  return db.query(`select * from staff_view.account_addons($1, $2)`, [staffId, accountId]);
}

/** `is_new` is false when the same request came before: then nothing was given and nobody is told again. */
export async function grantAddOn(
  db: StaffDb,
  input: {
    staffId: string;
    key: string;
    accountId: string;
    placeId: string | null;
    kind: string;
    quantity: number;
    price: { amountMinor: number; currency: string };
    reason: string;
    requestId: string;
  },
): Promise<AddOnRow & { is_new: boolean; owner_user_id: string | null; place_user_id: string | null }> {
  return one(
    await db.query<
      AddOnRow & { is_new: boolean; owner_user_id: string | null; place_user_id: string | null }
    >(`select * from staff_view.grant_addon($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`, [
      input.staffId,
      input.key,
      input.accountId,
      input.placeId,
      input.kind,
      input.quantity,
      input.price.amountMinor,
      input.price.currency,
      input.reason,
      input.requestId,
    ]),
  );
}

/** `email` is null without the permission to see members. */
export function places(
  db: StaffDb,
  staffId: string,
  accountId: string,
): Promise<(PlaceRow & { email: string | null })[]> {
  return db.query(`select * from staff_view.account_places($1, $2)`, [staffId, accountId]);
}

export interface LoginRow {
  userId: string;
  email: string;
  state: 'active' | 'deactivated' | 'deleting';
  authenticatorAppEnabled: boolean;
  createdAt: string;
  lastSignInAt: string | null;
  accounts: {
    accountId: string;
    region: 'eu';
    role: 'owner' | 'admin' | 'member';
    type: 'individual' | 'organization';
    name: string | null;
  }[];
}

export async function findLogin(
  db: StaffDb,
  staffId: string,
  email: string,
  requestId: string,
): Promise<LoginRow | null> {
  return one(
    await db.query<{ login: LoginRow | null }>(`select staff_view.find_login($1, $2, $3) as login`, [
      staffId,
      email,
      requestId,
    ]),
  ).login;
}

export async function setLoginState(
  db: StaffDb,
  input: { staffId: string; userId: string; state: string; reason: string; requestId: string },
): Promise<LoginRow> {
  return one(
    await db.query<{ login: LoginRow }>(`select staff_view.set_login_state($1, $2, $3, $4, $5) as login`, [
      input.staffId,
      input.userId,
      input.state,
      input.reason,
      input.requestId,
    ]),
  ).login;
}

// --- The platform owner opens a customer's knowledge (API-174..API-177, ADR-028) -----------------------------------

interface KnowledgeCaller {
  staffId: string;
  sessionId: string;
  requestId: string;
}

export async function startKnowledgeAccess(
  db: StaffDb,
  input: KnowledgeCaller & { accountId: string; reason: string },
): Promise<{ grant_id: string; expires_at: Date }> {
  return one(
    await db.query<{ grant_id: string; expires_at: Date }>(
      `select * from staff_view.start_knowledge_access($1, $2, $3, $4, $5)`,
      [input.staffId, input.sessionId, input.accountId, input.reason, input.requestId],
    ),
  );
}

/** The audit entry of one access, committed before the caller reads. Null: refused, and that is in the log. */
export async function recordKnowledgeAccess(
  db: StaffDb,
  input: KnowledgeCaller & { grantId: string; kind: 'list' | 'item' | 'file'; itemId: string | null },
): Promise<string | null> {
  return one(
    await db.query<{ entry: string | null }>(
      `select staff_view.record_knowledge_access($1, $2, $3, $4, $5, $6) as entry`,
      [input.staffId, input.sessionId, input.grantId, input.kind, input.itemId, input.requestId],
    ),
  ).entry;
}

type ShareScope = 'private' | 'members' | 'account';
export interface KnowledgeListRow {
  kind: 'kb_item' | 'knowledge_file';
  id: string;
  title: string;
  scope: ShareScope;
  updatedAt: string;
}
export interface KnowledgeItemRow {
  id: string;
  title: string;
  body: string;
  scope: ShareScope;
  updatedAt: string;
}
export interface KnowledgeFileRow {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  storageKey: string;
}

/** What the audit entry allows: a list, one item or one file. */
export async function readKnowledge<T>(
  db: StaffDb,
  { staffId, sessionId }: KnowledgeCaller,
  entryId: string,
  after: { at: string; id: string } | null = null,
  limit = 1,
): Promise<T | null> {
  return one(
    await db.query<{ found: T | null }>(
      `select staff_view.knowledge_read($1, $2, $3, $4::timestamptz, $5, $6) as found`,
      [staffId, sessionId, entryId, after?.at ?? null, after?.id ?? null, limit],
    ),
  ).found;
}

/** A numbered page of the list (RULE-198), and how many items and files there are. */
export async function readKnowledgePage(
  db: StaffDb,
  { staffId, sessionId }: KnowledgeCaller,
  entryId: string,
  offset: number,
  limit: number,
): Promise<{ items: KnowledgeListRow[]; total: number }> {
  return one(
    await db.query<{ found: { items: KnowledgeListRow[]; total: number } }>(
      `select staff_view.knowledge_read($1, $2, $3, null, null, $4, $5) as found`,
      [staffId, sessionId, entryId, limit, offset],
    ),
  ).found;
}

/** CR-028 (ADR-045 §1): the account and the person behind the platform owner's workspace. */
export interface Workspace {
  accountId: string;
  userId: string;
}

const WORKSPACE = `account_id as "accountId", user_id as "userId"`;

export async function workspace(db: StaffDb, staffId: string): Promise<Workspace | null> {
  const [row] = await db.query<Workspace>(`select ${WORKSPACE} from staff_view.workspace($1)`, [staffId]);
  return row ?? null;
}

export async function openWorkspace(db: StaffDb, staffId: string, language: 'ar' | 'en'): Promise<Workspace> {
  return one(
    await db.query<Workspace>(`select ${WORKSPACE} from staff_view.open_workspace($1, $2)`, [
      staffId,
      language,
    ]),
  );
}
