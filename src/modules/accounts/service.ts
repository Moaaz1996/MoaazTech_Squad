import { createHash } from 'node:crypto';

import { toNumber, type Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { Locale } from '@/lib/i18n/config';
import { agreedPriceOf, type AgreedPrice } from '@/lib/price';
import type { Clock } from '@/lib/time/clock';
import type {
  ActivityEvent,
  ActivityMetadata,
  AuthService,
  LoginUser,
  RequestMeta,
  SessionUser,
} from '@/modules/auth';

import * as repo from './repo';
import type { CreateAccountInput } from './schemas';

/**
 * CR-020 C2 (US-105, US-106; ADR-023, ADR-037 §4, ADR-038 §2): the account menu, a new account for an existing login,
 * the switch of the open account and the open account itself.
 */
export type SubscriptionStatus = 'none' | 'trial' | 'active' | 'expired' | 'cancelled';
/** `SubscriptionSummary` (openapi.yaml). `none`: the account waits for its activation. */
export interface SubscriptionSummary {
  status: SubscriptionStatus;
  live: boolean;
  planId: string | null;
  planName: string | null;
  startsAt: string | null;
  endsAt: string | null;
  /** RULE-159: only for the owner of the open account (API-146). */
  price?: AgreedPrice | null;
}
export type AccountState = repo.AccountRow['state'];
export type AccountType = repo.AccountRow['type'];

export interface AccountSummary {
  accountId: string;
  type: AccountType;
  name: string | null;
  role: SessionUser['role'];
  state: AccountState;
  subscription: SubscriptionSummary;
  createdAt: string;
}

/** `PendingInvitationSummary` (openapi.yaml). */
export interface PendingInvitation {
  invitationId: string;
  organizationName: string;
  role: 'admin' | 'member';
  expiresAt: string;
}

export interface CreateAccountStepInput {
  accountId: string;
  /** The account the person was in, when there is one (its time zone is copied). */
  fromAccountId: string | null;
  userId: string;
  uiLanguage: 'ar' | 'en';
  meta: RequestMeta;
  now: Date;
}
/** The system step that creates the rows (`src/jobs/system/accounts.ts`, wired by the container). */
export type CreateAccountStep = (input: CreateAccountStepInput) => Promise<{ accountId: string }>;

export interface AccountDeps {
  /** Tenant connection. */
  db: Db;
  clock: Clock;
  auth: Pick<AuthService, 'myAccounts' | 'mySubscriptions' | 'openAccount'>;
  createAccount: CreateAccountStep;
  /** The open invitations to this login's own address (login connection). */
  invitationsOf: (userId: string) => Promise<PendingInvitation[]>;
  /** Members and open invitations of the open account. */
  seats: () => Promise<{ open_invitations: number } | undefined>;
  activity: (
    tx: Db,
    accountId: string,
    event: ActivityEvent,
    meta: RequestMeta,
    metadata: ActivityMetadata,
  ) => Promise<void>;
}

const iso = (date: Date | null) => (date ? new Date(date).toISOString() : null);

export function subscriptionOf(row: repo.SubscriptionRow | undefined, locale: Locale): SubscriptionSummary {
  if (!row)
    return { status: 'none', live: false, planId: null, planName: null, startsAt: null, endsAt: null };
  return {
    status: row.status,
    live: row.live,
    planId: row.plan_id,
    planName: locale === 'ar' ? row.plan_name_ar : row.plan_name_en,
    startsAt: iso(row.starts_at),
    endsAt: iso(row.ends_at),
  };
}

/** A UUID (version 8 layout) made from the login and the Idempotency-Key: the same request names the same account. */
export function accountIdFor(userId: string, key: string): string {
  const h = createHash('sha256').update(`msq-account-v1:${userId}:${key.toLowerCase()}`).digest();
  h[6] = ((h[6] ?? 0) & 0x0f) | 0x80;
  h[8] = ((h[8] ?? 0) & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

export class AccountService {
  constructor(private readonly deps: AccountDeps) {}

  /** API-135. An invitation is accepted from its e-mailed link (API-140 needs the token); the list only says it is there. */
  async mine(userId: string, locale: Locale) {
    const [{ accounts, lastAccountId }, subscriptions, invitations] = await Promise.all([
      this.deps.auth.myAccounts(userId),
      this.deps.auth.mySubscriptions(userId),
      this.deps.invitationsOf(userId),
    ]);
    return {
      accounts: accounts.map((a): AccountSummary => ({
        accountId: a.account_id,
        type: a.account_type,
        name: a.name,
        role: a.role,
        state: a.state,
        subscription: subscriptionOf(
          subscriptions.find((s) => s.account_id === a.account_id),
          locale,
        ),
        createdAt: new Date(a.created_at).toISOString(),
      })),
      pendingInvitations: invitations,
      lastAccountId,
    };
  }

  /** API-137. */
  async open(user: LoginUser, accountId: string, meta: RequestMeta, locale: Locale) {
    const account = await this.deps.auth.openAccount(user, accountId.toLowerCase(), meta);
    return this.opened(user.userId, account.account_id, locale);
  }

  /** `ActiveAccount`: the answer of API-137, API-136 and API-140. */
  async opened(userId: string, accountId: string, locale: Locale) {
    const subscriptions = await this.deps.auth.mySubscriptions(userId);
    return {
      accountId,
      subscription: subscriptionOf(
        subscriptions.find((s) => s.account_id === accountId),
        locale,
      ),
    };
  }

  /** API-136: the personal account of a person who has none (EC-252). It gets no trial, waits, and is now the open one. */
  async create(
    user: LoginUser,
    input: CreateAccountInput,
    idempotencyKey: string,
    meta: RequestMeta,
    locale: Locale,
  ) {
    const { accountId } = await this.deps.createAccount({
      accountId: accountIdFor(user.userId, idempotencyKey),
      fromAccountId: user.accountId,
      userId: user.userId,
      uiLanguage: input.uiLanguage,
      meta,
      now: this.deps.clock.now(),
    });
    return this.open(user, accountId, meta, locale);
  }

  /** The plan of the open account, for the settings of its owner (US-156). */
  async plan(locale: Locale): Promise<SubscriptionSummary> {
    const [subscription, price] = await Promise.all([
      repo.currentSubscription(this.deps.db),
      repo.currentPrice(this.deps.db),
    ]);
    return { ...subscriptionOf(subscription, locale), price: agreedPriceOf(price) };
  }

  /** API-146. */
  async get(user: SessionUser, locale: Locale) {
    const [account, usage, seats, limits, subscription] = await Promise.all([
      repo.findAccount(this.deps.db, user.accountId),
      repo.currentUsage(this.deps.db),
      this.deps.seats(),
      repo.currentEntitlements(this.deps.db),
      user.role === 'owner'
        ? this.plan(locale)
        : repo.currentSubscription(this.deps.db).then((row) => subscriptionOf(row, locale)),
    ]);
    if (!account || !usage || !seats || !limits) throw new AppError('MEMBERSHIP_ENDED');
    return {
      id: account.id,
      type: account.type,
      name: account.type === 'organization' ? account.name : null,
      region: account.region,
      state: account.state,
      myRole: user.role,
      limits: {
        seats: limits.seat_limit,
        invitationsPerDay: limits.invitations_per_day,
        storageBytes: toNumber(limits.storage_quota_bytes),
        activeTasks: limits.active_task_limit,
        agents: limits.enabled_agent_limit,
        platformSearchesPerMonth: limits.platform_search_monthly_limit,
      },
      usage: {
        members: usage.members,
        openInvitations: seats.open_invitations,
        storageBytes: toNumber(usage.storage_bytes),
        activeTasks: usage.active_tasks,
        agents: usage.agents,
      },
      subscription,
      deleteAfter: account.delete_after ? new Date(account.delete_after).toISOString() : null,
      createdAt: new Date(account.created_at).toISOString(),
      activatedAt: account.activated_at ? new Date(account.activated_at).toISOString() : null,
    };
  }

  /** For "x of y" on the tracking page: how many active tasks this person may have (in a team the own part, RULE-157). */
  activeTaskLimit(): Promise<number> {
    return repo.activeTaskLimit(this.deps.db);
  }

  /** API-147: owner and admins of an organization (RULE-107); an individual account has no name. */
  async rename(user: SessionUser, name: string, meta: RequestMeta, locale: Locale) {
    if (user.role === 'member') throw new AppError('FORBIDDEN');
    await this.deps.db.transaction(async (tx) => {
      const account = await repo.findAccount(tx, user.accountId);
      if (!account) throw new AppError('MEMBERSHIP_ENDED');
      if (account.type !== 'organization') throw new AppError('FORBIDDEN');
      if (await repo.renameAccount(tx, user.accountId, name))
        await this.deps.activity(tx, user.accountId, 'settings_changed', meta, {
          fields: 'organizationName',
        });
    });
    return this.get(user, locale);
  }
}
