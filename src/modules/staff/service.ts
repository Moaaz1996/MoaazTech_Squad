import { z } from 'zod';

import { toNumber, type StaffDb } from '@/lib/db/types';
import { AppError, isAppError, databaseRefusal } from '@/lib/errors';
import type { Locale } from '@/lib/i18n/config';
import { encodeCursor, numberedPage, refuseBoth } from '@/lib/pagination';
import { placeOf } from '@/lib/places';
import { agreedPriceOf, type GivenPeriod } from '@/lib/price';
import type { Clock } from '@/lib/time/clock';
import { localDateRange, localDayBounds } from '@/lib/time/local';

import { instant, readCursor } from './cursor';
import { DashboardTotals, type DashboardAccess } from './dashboard';
import * as repo from './repo';
import type {
  AccountAgentSwap,
  AccountListQuery,
  AccountLimitsChange,
  AccountStateChange,
  AddOnGrant,
  AgentUsageQuery,
  ErrorLogQuery,
  LoginStateChange,
  MemberListQuery,
  PlanCreate,
  PlanPatch,
  PlatformSettingsPatch,
  SearchUsageQuery,
  SubscriptionChange,
} from './schemas';

/** What the owner of the account is told after a change (RULE-120, EC-210). Sent after the answer. */
export type AccountStateNotice = { accountId: string; ownerUserId: string } & (
  | { state: 'active'; trialEndsAt: Date | null }
  | { state: 'deactivated'; ownerEmail: string; accountName: string | null }
);

/** RULE-123: a login was deactivated or works again. Sent after the answer. */
export interface LoginStateNotice {
  userId: string;
  email: string;
  state: 'active' | 'deactivated';
}

/** API-207: the account has a plan, a new one or the same with another end. */
export interface PlanNotice {
  accountId: string;
  userId: string;
  plan: { en: string; ar: string };
  endsAt: Date | null;
}

/** API-208: extra searches or tasks for the account, or for one member of the team. */
export interface AddOnNotice {
  id: string;
  accountId: string;
  /** The owner of the account. */
  ownerUserId: string | null;
  /** The person whose place got it; null = the whole account. */
  memberUserId: string | null;
  kind: 'searches' | 'tasks';
  quantity: number;
  expiresAt: Date;
}

/** RULE-146: a chosen agent was exchanged by the staff. */
export interface AgentSwapNotice {
  accountId: string;
  userId: string;
  old: { en: string; ar: string };
  new: { en: string; ar: string };
}

export interface StaffDeps {
  /** Undefined while the staff connection is not configured: the account pages answer 503. */
  db: StaffDb | undefined;
  notifyOwner: (notice: AccountStateNotice) => void;
  notifySwap: (notices: AgentSwapNotice[]) => void;
  notifyPlan: (notice: PlanNotice) => void;
  notifyAddOn: (notice: AddOnNotice) => void;
  notifyLogin: (notice: LoginStateNotice) => void;
  clock: Clock;
}

/** One request of a staff member: who, and which request (the audit log joins them). */
export interface StaffCall {
  staffId: string;
  requestId: string;
  locale: Locale;
}

const accountPosition = z.object({ w: z.union([z.literal(0), z.literal(1)]), c: instant, i: z.uuid() });
const memberPosition = z.object({ j: instant, u: z.uuid() });
const errorPosition = z.object({ at: instant, id: z.uuid() });
const usagePosition = z.object({ n: z.number().int().min(0), u: z.uuid(), a: z.uuid() });

const searchPosition = z.object({
  s: z.number().int().min(0).max(100),
  n: z.number().int().min(0),
  a: z.uuid(),
});

/** API-171 without a start: the last 30 days. */
const USAGE_RANGE_MS = 30 * 24 * 3_600_000;

const iso = (date: Date | null) => (date ? new Date(date).toISOString() : null);

/** API `LoginSummary`. */
function loginOf(login: repo.LoginRow) {
  return {
    ...login,
    createdAt: new Date(login.createdAt).toISOString(),
    lastSignInAt: login.lastSignInAt && new Date(login.lastSignInAt).toISOString(),
  };
}

function subscriptionOf(row: repo.AccountRow, locale: Locale) {
  return {
    status: row.subscription_status,
    live: row.subscription_live,
    planId: row.plan_id,
    planName: locale === 'ar' ? row.plan_name_ar : row.plan_name_en,
    startsAt: iso(row.subscription_starts_at),
    endsAt: iso(row.subscription_ends_at),
    price: agreedPriceOf(row),
  };
}

/** API `AddOn`. */
const addOnOf = (row: repo.AddOnRow) => ({
  id: row.id,
  placeId: row.place_id,
  kind: row.kind,
  quantity: row.quantity,
  remaining: row.remaining,
  price: { amountMinor: toNumber(row.price_amount_minor), currency: row.price_currency },
  grantedAt: new Date(row.granted_at).toISOString(),
  expiresAt: new Date(row.expires_at).toISOString(),
});

/** API `Plan`. */
function planOf(p: repo.PlanRow) {
  return {
    id: p.id,
    code: p.code,
    nameEn: p.name_en,
    nameAr: p.name_ar,
    kind: p.kind,
    accountType: p.account_type,
    trialDays: p.trial_days,
    isDefaultTrial: p.is_default_trial,
    limits: {
      seatLimit: p.seat_limit,
      enabledAgentLimit: p.enabled_agent_limit,
      invitationsPerDay: p.invitations_per_day,
      storageQuotaBytes: toNumber(p.storage_quota_bytes),
      activeTaskLimit: p.active_task_limit,
      platformSearchMonthlyLimit: p.platform_search_monthly_limit,
      monthlyTokenLimit: p.monthly_token_limit === null ? null : toNumber(p.monthly_token_limit),
    },
    agents: { all: p.all_agents, agentIds: p.agent_ids },
    filesAndCalendars: p.app_files_calendars,
    mail: p.app_mail,
    prices: p.prices,
    discount: p.discount,
    pricesNow: p.prices_now,
    accountCount: p.account_count,
    archivedAt: iso(p.archived_at),
    createdAt: new Date(p.created_at).toISOString(),
    updatedAt: new Date(p.updated_at).toISOString(),
  };
}

const priceOf = (change: { period?: GivenPeriod; expectedPriceMinor?: number }) => ({
  period: change.period ?? null,
  expectedPriceMinor: change.expectedPriceMinor ?? null,
});

/** Columns of a plan; a value that is not given is left out and stays as it is. */
function planValues(plan: PlanPatch & Partial<Omit<PlanCreate, 'discount'>>): Record<string, unknown> {
  const { limits, agents, discount } = plan;
  const values = {
    kind: plan.kind,
    account_type: plan.accountType,
    name_en: plan.nameEn,
    name_ar: plan.nameAr,
    trial_days: plan.trialDays,
    is_default_trial: plan.isDefaultTrial,
    archived: plan.archived,
    seat_limit: limits?.seatLimit,
    enabled_agent_limit: limits?.enabledAgentLimit,
    invitations_per_day: limits?.invitationsPerDay,
    storage_quota_bytes: limits?.storageQuotaBytes,
    active_task_limit: limits?.activeTaskLimit,
    platform_search_monthly_limit: limits?.platformSearchMonthlyLimit,
    monthly_token_limit: limits?.monthlyTokenLimit,
    all_agents: agents?.all,
    agent_ids: agents?.agentIds,
    app_files_calendars: plan.filesAndCalendars,
    app_mail: plan.mail,
    prices: plan.prices,
    discount: discount && {
      percent: discount.percent,
      applies_to: discount.appliesTo,
      starts_on: discount.startsOn,
      ends_on: discount.endsOn,
    },
  };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
}

/**
 * CR-020 C3 (US-114, US-116; FR-130, FR-132; RULE-115..RULE-117, RULE-120, RULE-132; ADR-027 §2, ADR-032 §1, ADR-040 §4):
 * the accounts as the platform staff see them. Ids, names, numbers and states only; the database role behind it cannot
 * read a chat, a file or a note.
 */
export class StaffService {
  private readonly totals: DashboardTotals;

  constructor(private readonly deps: StaffDeps) {
    this.totals = new DashboardTotals({ db: () => this.db, clock: deps.clock });
  }

  private get db(): StaffDb {
    const { db } = this.deps;
    if (!db) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'STAFF_DATABASE_URL is not configured.' });
    return db;
  }

  /** API-167: accounts that wait for activation first, then the newest. Opening the list is not audited. */
  async accounts(query: AccountListQuery, locale: Locale) {
    const at = readCursor(accountPosition, query.cursor);
    const filter = { q: query.q || null, state: query.state ?? null, type: query.type ?? null };
    const { offset, paged } = await numberedPage(query, () => repo.countAccounts(this.db, filter));
    const rows = await repo.listAccounts(this.db, {
      ...filter,
      offset,
      after: at && { waiting: at.w === 1, createdAt: at.c, id: at.i },
      limit: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map((row) => ({
        accountId: row.account_id,
        type: row.type,
        name: row.name,
        subscription: subscriptionOf(row, locale),
        state: row.state,
        ...(row.owner_email ? { ownerEmail: row.owner_email } : {}),
        createdAt: new Date(row.created_at).toISOString(),
        activatedAt: iso(row.activated_at),
      })),
      nextCursor:
        rows.length > page.length && last
          ? encodeCursor({ w: last.waiting ? 1 : 0, c: last.position, i: last.account_id })
          : null,
      ...paged,
    };
  }

  /** API-233 (CR-022, RULE-141): opening the dashboard shows no single account, so it is not audited. */
  async dashboard(staffId: string, access: DashboardAccess, timeZone?: string) {
    return this.totals.read(staffId, access, timeZone);
  }

  /** API-238 (CR-022, RULE-142): how customers' AI connections are doing, per provider. */
  customerConnections(staffId: string) {
    return repo.customerConnectionTotals(this.db, staffId);
  }

  waitingCount(): Promise<number> {
    return repo.countWaiting(this.db);
  }

  /** For the audit log page, which knows only ids. */
  async accountNames(ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await repo.accountNames(this.db, ids);
    return new Map(rows.map((r) => [r.account_id, r.name ?? r.account_id]));
  }

  /** For the usage page, whose opening is in the audit log. The caller has checked `members.view`. */
  async memberNames(accountId: string, ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await repo.memberNames(this.db, accountId, ids);
    return new Map(rows.map((r) => [r.user_id, r.email]));
  }

  /** API-169 (W-C3a): the audit entry is committed first; if it cannot be written nothing is shown. */
  async account(call: StaffCall, accountId: string) {
    await this.audited(call, 'account.view', accountId);
    return this.details(accountId, call.locale);
  }

  /** API-170. */
  async members(call: StaffCall, accountId: string, query: MemberListQuery) {
    const at = readCursor(memberPosition, query.cursor);
    refuseBoth(query);
    await this.audited(call, 'members.view', accountId);
    const { offset, paged } = await numberedPage(query, () => repo.countMembers(this.db, accountId));
    const rows = await repo.listMembers(
      this.db,
      accountId,
      at && { joinedAt: at.j, userId: at.u },
      query.limit + 1,
      offset,
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map((m) => ({
        userId: m.user_id,
        email: m.email,
        displayName: m.display_name,
        role: m.role,
        state: m.state,
        lastSignInAt: iso(m.last_sign_in_at),
        authenticatorAppEnabled: m.totp_enabled ?? false,
      })),
      nextCursor:
        rows.length > page.length && last ? encodeCursor({ j: last.position, u: last.user_id }) : null,
      ...paged,
    };
  }

  /**
   * API-185 (RULE-125): errors in groups, newest first; ids and codes only. Looking at the log of one account goes to the
   * audit log first.
   */
  async errorLog(call: StaffCall, { cursor, page: wanted, limit, ...filter }: ErrorLogQuery) {
    const after = readCursor(errorPosition, cursor);
    refuseBoth({ page: wanted, cursor });
    if (filter.accountId) await this.audited(call, 'errors.view', filter.accountId);
    const { offset, paged } = await numberedPage({ page: wanted, cursor, limit }, () =>
      repo.countErrors(this.db, call.staffId, filter),
    );
    const rows = await repo.errorLog(this.db, call.staffId, filter, after, limit + 1, offset);
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    return {
      items: page.map((e) => ({
        id: e.id,
        firstAt: new Date(e.first_at).toISOString(),
        lastAt: new Date(e.last_at).toISOString(),
        count: e.count,
        region: e.region,
        accountId: e.account_id,
        userId: e.user_id,
        ...(e.user_email ? { userEmail: e.user_email } : {}),
        action: e.action,
        code: e.error_code,
        httpStatus: e.http_status,
        references: e.reference_ids,
      })),
      nextCursor:
        rows.length > page.length && last ? encodeCursor({ at: last.cursor_at, id: last.id }) : null,
      ...paged,
    };
  }

  /** The actions and codes that are in the log now, for the filters of its page. */
  errorLogFilters(staffId: string) {
    return repo.errorLogFilters(this.db, staffId);
  }

  /** API-209 (RULE-131, RULE-116): the web searches of all accounts in a UTC month. Numbers only. */
  async searchUsage({ staffId, locale }: StaffCall, query: SearchUsageQuery) {
    const after = readCursor(searchPosition, query.cursor);
    const periodStart = query.month ?? `${this.deps.clock.now().toISOString().slice(0, 7)}-01`;
    const { offset, paged } = await numberedPage(query, () =>
      repo.countSearchUsage(this.db, staffId, periodStart, query.atLeastPercent),
    );
    const [rows, totals] = await Promise.all([
      repo.searchUsage(this.db, staffId, periodStart, query.atLeastPercent, after, query.limit + 1, offset),
      repo.searchUsageTotals(this.db, staffId, periodStart),
    ]);
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      periodStart,
      totals: {
        platformUsed: toNumber(totals.platform_used),
        providerUsed: toNumber(totals.provider_used),
        accountsAtLimit: toNumber(totals.at_limit),
      },
      items: page.map((u) => ({
        accountId: u.account_id,
        type: u.account_type,
        name: u.account_name,
        planName: locale === 'ar' ? u.plan_name_ar : u.plan_name_en,
        platformUsed: u.platform_used,
        platformLimit: u.platform_limit,
        addOnSearchesRemaining: u.addon_remaining,
        providerUsed: u.provider_used,
        limitReachedAt: iso(u.limit_reached_at),
      })),
      nextCursor:
        rows.length > page.length && last
          ? encodeCursor({ s: last.share, n: last.platform_used, a: last.account_id })
          : null,
      ...paged,
    };
  }

  /** API-171 (RULE-129): who uses which agent, in whole days of `timeZone`. Counts and dates only (EC-230). */
  async agentUsage(call: StaffCall, accountId: string, query: AgentUsageQuery, timeZone: string) {
    const after = readCursor(usagePosition, query.cursor);
    const { start, end } = localDateRange(query.from, query.to, timeZone);
    const to = end ?? localDayBounds(this.deps.clock.now(), timeZone).end;
    const from = start ?? new Date(to.getTime() - USAGE_RANGE_MS);
    refuseBoth(query);
    await this.audited(call, 'agent_usage.view', accountId);
    const { offset, paged } = await numberedPage(query, () =>
      repo.countAgentUsage(this.db, call.staffId, accountId, { from, to }),
    );
    const rows = await repo.agentUsage(
      this.db,
      call.staffId,
      accountId,
      { from, to },
      after,
      query.limit + 1,
      offset,
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map((u) => ({
        userId: u.user_id,
        agentId: u.agent_id,
        agentName: call.locale === 'ar' ? u.name_ar : u.name_en,
        messages: u.messages,
        aiTokens: toNumber(u.ai_tokens),
        lastUsedAt: iso(u.last_used_at),
      })),
      nextCursor:
        rows.length > page.length && last
          ? encodeCursor({ n: last.messages, u: last.user_id, a: last.agent_id })
          : null,
      ...paged,
    };
  }

  /** API-172: the database function checks the person, the transition and the plan, and writes the audit entry. */
  async changeState(call: StaffCall, accountId: string, change: AccountStateChange) {
    const reason = change.reason?.trim() ?? '';
    if (!reason) throw new AppError('REASON_REQUIRED');
    const done = await this.withPrice(call, accountId, change, () =>
      repo.setAccountState(this.db, {
        staffId: call.staffId,
        accountId,
        state: change.state,
        planId: change.planId ?? null,
        ...priceOf(change),
        reason,
        requestId: call.requestId,
      }),
    );
    const details = await this.details(accountId, call.locale);
    const { ownerEmail } = details;
    if (done.owner_user_id && ownerEmail && change.state !== 'read_only') {
      const owner = { accountId, ownerUserId: done.owner_user_id };
      this.deps.notifyOwner(
        change.state === 'active'
          ? { ...owner, state: 'active', trialEndsAt: done.trial_ends_at && new Date(done.trial_ends_at) }
          : { ...owner, state: 'deactivated', ownerEmail, accountName: details.account.name },
      );
    }
    return details;
  }

  /** The limits an account has of its own and those of its plan, for the form. The caller has opened the account (API-169). */
  async limitChoices(staffId: string, accountId: string): Promise<repo.LimitChoices> {
    const limits = await repo.accountLimits(this.db, staffId, accountId);
    if (!limits) throw new AppError('NOT_FOUND');
    return limits;
  }

  /** API-173 (RULE-124, ADR-040 §5): null follows the plan. The database checks the person, the type and SEC-079. */
  async changeLimits(call: StaffCall, accountId: string, { limits, reason = '' }: AccountLimitsChange) {
    await repo.setAccountLimits(this.db, { ...call, accountId, limits, reason });
    return (await this.details(accountId, call.locale)).account.limits;
  }

  /**
   * API-207 (RULE-120, RULE-132, SEC-079): another plan, or the same one with another end. The database checks the person, the
   * account and the plan; the owner of the account is told.
   */
  async changeSubscription(call: StaffCall, accountId: string, change: SubscriptionChange) {
    const { staffId, requestId } = call;
    const done = await this.withPrice(call, accountId, change, () =>
      repo.setSubscription(this.db, {
        staffId,
        requestId,
        accountId,
        planId: change.planId,
        endsAt: change.endsAt ?? null,
        ...priceOf(change),
        reason: change.reason,
      }),
    );
    if (done.owner_user_id) {
      this.deps.notifyPlan({
        accountId,
        userId: done.owner_user_id,
        plan: { en: done.plan_name_en, ar: done.plan_name_ar },
        endsAt: done.ends_at && new Date(done.ends_at),
      });
    }
    return (await this.details(accountId, call.locale)).account.subscription;
  }

  /** EC-318: when the price is no longer the shown one, the answer has the new one. */
  private async withPrice<T>(
    call: StaffCall,
    accountId: string,
    { planId, period }: { planId?: string; period?: GivenPeriod },
    give: () => Promise<T>,
  ): Promise<T> {
    try {
      return await give();
    } catch (error) {
      if (databaseRefusal(error) !== 'PRICE_CHANGED') throw error;
      const { prices } = await this.prices(call.staffId, accountId);
      const price = prices.find((p) => p.planId === planId && p.period === period);
      throw new AppError('PRICE_CHANGED', { cause: error, extensions: { price: price ?? null } });
    }
  }

  /** What every paid plan costs this account now, and its own discount (RULE-160). The caller has opened the account. */
  async prices(staffId: string, accountId: string) {
    const found = await repo.accountPrices(this.db, staffId, accountId);
    if (!found) throw new AppError('NOT_FOUND');
    return found;
  }

  /** API-248 (platform owner; the database checks it again and writes the audit entry). */
  async changeDiscount(call: StaffCall, accountId: string, discount: repo.Discount | null, reason: string) {
    await repo.setAccountDiscount(this.db, { ...call, accountId, discount, reason });
    return (await this.prices(call.staffId, accountId)).discount;
  }

  /** The places of an organization for its page in the portal, read only (RULE-157). The caller has opened the account (API-169). */
  async places(staffId: string, accountId: string) {
    const [rows, addOns] = await Promise.all([
      repo.places(this.db, staffId, accountId),
      this.addOns(staffId, accountId),
    ]);
    return rows.map((row) => ({ ...placeOf(row, addOns), email: row.email }));
  }

  /** The add-ons that have not ended, for the page of the account. */
  async addOns(staffId: string, accountId: string) {
    return (await repo.addOns(this.db, staffId, accountId)).map(addOnOf);
  }

  /**
   * API-208 (RULE-135, SEC-079): the database checks the person, the plan and the place, and sets the end. `key` becomes the id
   * of the add-on, so a request that is sent twice gives one.
   */
  async grantAddOn(call: StaffCall, accountId: string, key: string, grant: AddOnGrant) {
    const { staffId, requestId } = call;
    const placeId = grant.placeId ?? null;
    const row = await repo.grantAddOn(this.db, { ...grant, staffId, requestId, accountId, key, placeId });
    if (row.is_new) {
      this.deps.notifyAddOn({
        id: row.id,
        accountId,
        ownerUserId: row.owner_user_id,
        memberUserId: row.place_user_id,
        kind: row.kind,
        quantity: row.quantity,
        expiresAt: new Date(row.expires_at),
      });
    }
    return addOnOf(row);
  }

  /** API-178 (RULE-116, RULE-123): the exact address, or nobody. Finding a login is in the audit log. */
  async findLogin(call: StaffCall, email: string) {
    const login = await repo.findLogin(this.db, call.staffId, email, call.requestId);
    return { items: login ? [loginOf(login)] : [] };
  }

  /** API-179 (EC-211). */
  async changeLoginState(call: StaffCall, userId: string, { state, reason = '' }: LoginStateChange) {
    const { staffId, requestId } = call;
    const login = await repo.setLoginState(this.db, { staffId, userId, state, reason, requestId });
    this.deps.notifyLogin({ userId, email: login.email, state });
    return loginOf(login);
  }

  /** API-226 `PlatformSettings` (CR-021, RULE-120). */
  async settings() {
    const row = await repo.platformSetting(this.db);
    return {
      automaticTrialStart: row.automatic_trial_start,
      automaticTrialsPerDay: row.automatic_trials_per_day,
      automaticTrialsToday: row.automatic_trials_today,
      dailySummary: {
        enabled: row.summary_enabled,
        time: row.summary_time,
        topics: row.summary_topics,
        language: row.summary_language,
      },
      contactEmail: row.contact_email,
      teamsChannel: row.teams_channel,
      openApps: row.apps_open,
    };
  }

  /**
   * API-227: the trial start, for accounts created from now on (EC-253), the daily summary, and the contact address of the
   * landing page (CR-031), and Microsoft Teams (CR-036). The database checks the person again and writes an audit entry for each.
   */
  async changeSettings(
    call: StaffCall,
    { dailySummary, contactEmail, teamsChannel, openApps, reason = '', ...trials }: PlatformSettingsPatch,
  ) {
    const by = { staffId: call.staffId, requestId: call.requestId, reason };
    await this.db.transaction(async (tx) => {
      if (Object.values(trials).some((value) => value !== undefined))
        await repo.setPlatformSetting(tx, { ...trials, ...by });
      if (dailySummary) await repo.setDailySummary(tx, { ...dailySummary, ...by });
      if (contactEmail !== undefined) await repo.setContactEmail(tx, { ...by, email: contactEmail });
      if (teamsChannel !== undefined) await repo.setTeamsChannel(tx, { ...by, open: teamsChannel });
      if (openApps !== undefined) await repo.setAppsOpen(tx, { ...by, apps: openApps });
    });
    return this.settings();
  }

  /** CR-035 (RULE-154): how many accounts connected each app. */
  appUse() {
    return repo.appUse(this.db);
  }

  /** CR-028 (ADR-045): the open workspace of the platform owner; null before API-249. The database checks the person. */
  workspace(staffId: string): Promise<repo.Workspace | null> {
    return repo.workspace(this.db, staffId);
  }

  /** API-249: makes it at the first opening; a repeated or parallel request gives the same one (EC-321). */
  openWorkspace(staffId: string, language: Locale): Promise<repo.Workspace> {
    return repo.openWorkspace(this.db, staffId, language);
  }

  /** API-204. */
  async plans(includeArchived: boolean) {
    const rows = await repo.listPlans(this.db, includeArchived);
    return {
      items: rows.map(planOf),
    };
  }

  /** API-205 (platform owner; the database checks it again and writes the audit entry). */
  createPlan(call: StaffCall, plan: PlanCreate) {
    return this.savePlan(call, null, planValues(plan));
  }

  /** API-206: limits count from the next request of every account on the plan (EC-217); chosen agents stay (EC-274). */
  changePlan(call: StaffCall, planId: string, change: PlanPatch) {
    return this.savePlan(call, planId, planValues(change));
  }

  private async savePlan(
    { staffId, requestId }: StaffCall,
    planId: string | null,
    values: Record<string, unknown>,
  ) {
    const id = await repo.savePlan(this.db, { staffId, planId, values, requestId });
    const saved = (await repo.listPlans(this.db, true)).find((p) => p.id === id);
    if (!saved) throw new AppError('NOT_FOUND');
    return planOf(saved);
  }

  /** API-245 (US-145): the agents an account has chosen, and the others of its plan. Logged like the account page. */
  async accountAgents(call: StaffCall, accountId: string) {
    await this.audited(call, 'account.agents_view', accountId);
    return this.agentsOf(call.staffId, accountId);
  }

  /** API-246 (RULE-146): the only way to exchange a chosen agent. The owner and the admins of the account are told. */
  async swapAgent(call: StaffCall, accountId: string, swap: AccountAgentSwap) {
    const { staffId, requestId } = call;
    const told = await repo.swapAccountAgent(this.db, { ...swap, staffId, accountId, requestId });
    this.deps.notifySwap(
      told.map((t) => ({
        accountId,
        userId: t.user_id,
        old: { en: t.old_en, ar: t.old_ar },
        new: { en: t.new_en, ar: t.new_ar },
      })),
    );
    return this.agentsOf(staffId, accountId);
  }

  private async agentsOf(staffId: string, accountId: string) {
    const agents = await repo.accountAgents(this.db, staffId, accountId);
    if (!agents) throw new AppError('NOT_FOUND');
    return {
      ...agents,
      chosen: agents.chosen.map((a) => ({ ...a, chosenAt: new Date(a.chosenAt).toISOString() })),
    };
  }

  private async audited(call: StaffCall, action: repo.ViewAction, accountId: string): Promise<void> {
    let found: boolean;
    try {
      found = await repo.recordView(this.db, call.staffId, action, accountId, call.requestId);
    } catch (error) {
      if (isAppError(error) || databaseRefusal(error)) throw error;
      throw new AppError('SERVICE_UNAVAILABLE', { cause: error });
    }
    if (!found) throw new AppError('NOT_FOUND');
  }

  private async details(accountId: string, locale: Locale) {
    const found = await repo.findAccount(this.db, accountId);
    if (!found) throw new AppError('NOT_FOUND');
    const { account: a, numbers: n } = found;
    const storageBytes = toNumber(n.storage_bytes);
    return {
      account: {
        id: a.account_id,
        type: a.type,
        name: a.name,
        region: a.region,
        state: a.state,
        limits: {
          seats: n.seat_limit,
          invitationsPerDay: n.invitations_per_day,
          storageBytes: toNumber(n.storage_quota_bytes),
          activeTasks: n.active_task_limit,
          agents: n.enabled_agent_limit,
          platformSearchesPerMonth: n.platform_search_monthly_limit,
        },
        usage: {
          members: n.members,
          openInvitations: n.open_invitations,
          storageBytes,
          activeTasks: n.active_tasks,
          agents: n.agents,
        },
        subscription: subscriptionOf(a, locale),
        deleteAfter: iso(a.delete_after),
        createdAt: new Date(a.created_at).toISOString(),
        activatedAt: iso(a.activated_at),
      },
      ownerEmail: a.owner_email,
      counts: {
        messages30d: n.messages_30d,
        aiTokens30d: toNumber(n.ai_tokens_30d),
        aiCostMicroUsd30d: toNumber(n.ai_cost_micros_usd_30d),
        storageBytes,
        files: n.files,
        agents: n.agents,
        trackingTasks: n.active_tasks,
      },
      aiConnection: { status: n.ai_status, provider: n.ai_provider },
    };
  }
}

export type StaffAccountDetails = Awaited<ReturnType<StaffService['account']>>;
export type StaffAccountPage = Awaited<ReturnType<StaffService['accounts']>>;
export type StaffMemberPage = Awaited<ReturnType<StaffService['members']>>;
export type PlatformSettings = Awaited<ReturnType<StaffService['settings']>>;
export type StaffPlaceList = Awaited<ReturnType<StaffService['places']>>;
export type StaffAddOn = ReturnType<typeof addOnOf>;
export type StaffPlanList = Awaited<ReturnType<StaffService['plans']>>;
export type CustomerAiConnectionTotals = Awaited<ReturnType<StaffService['customerConnections']>>;
export type StaffAccountAgents = Awaited<ReturnType<StaffService['accountAgents']>>;
export type StaffLogin = ReturnType<typeof loginOf>;
