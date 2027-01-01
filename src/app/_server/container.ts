import { createHmac } from 'node:crypto';

import { after } from 'next/server';

import { GoogleApps, MicrosoftApps } from '@/apps';
import { ResendEmailAdapter } from '@/channels/email/resend';
import { TeamsConnector } from '@/channels/teams/connector';
import { TeamsTransport } from '@/channels/teams/transport';
import { TeamsVerifier } from '@/channels/teams/verify';
import { TelegramBotApi } from '@/channels/telegram/bot-api';
import { TelegramBotTransport } from '@/channels/telegram/transport';
import { createJobHandlers } from '@/jobs/handlers';
import { JobRunner, type JobHandlers, type RunnerOptions } from '@/jobs/runner';
import {
  claimDailySummary,
  cleanUpAppLinks,
  cleanUpErrorLog,
  cleanUpSignUps,
  cleanUpStaffRecords,
  createAccountForLogin,
  dailyReportAccounts,
  dailySummaryFacts,
  dueTaskOwners,
  endDailySummary,
  partResets,
  partResetTold,
  deletionReminders,
  deletionReminderSent,
  purgeDeleted,
  trialReminders,
  type TrialStage,
  finishSignUp,
  forEachContext,
  getSystemDb,
  groupErrors,
} from '@/jobs/system';

import { sha256Hex } from '@/lib/crypto/hash';
import { createKeyring, type Keyring } from '@/lib/crypto/envelope';
import { getDb } from '@/lib/db/client';
import { withAccountContext } from '@/lib/db/context';
import { getGlobalDb } from '@/lib/db/global';
import { getStaffDb } from '@/lib/db/staff';
import type { Db, GlobalDb, StaffDb, SystemDb } from '@/lib/db/types';
import { e2eUpstreamOrigin, serverEnv, type ServerEnv } from '@/lib/env';
import { setErrorSink } from '@/lib/error-log';
import { AppError } from '@/lib/errors';
import { signedHeaders } from '@/lib/crypto/request-signature';
import { intlLocaleOf } from '@/lib/i18n/config';
import { messagesFor } from '@/lib/i18n/messages';
import { logger } from '@/lib/logger';
import { consumeToken, RATE_LIMITS } from '@/lib/rate-limit';
import { deleteNow } from '@/lib/storage/delete-now';
import { objectStoreFromEnv } from '@/lib/storage/from-env';
import { storageMaxFileBytes as storageMaxFileBytesFor } from '@/lib/storage/limits';
import type { ObjectStore } from '@/lib/storage/object-store';
import { systemClock, type Clock } from '@/lib/time/clock';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';
import { AccountService, DeletionService, sendDeletionMail, StorageService } from '@/modules/accounts';
import { AgentService } from '@/modules/agents';
import { AppService } from '@/modules/apps';
import {
  AgentTestService,
  CatalogueService,
  CatalogueTrainingService,
  cleanUpTrainingFiles,
  type CatalogueNotice,
} from '@/modules/catalogue';
import {
  AiConnectionService,
  ModelGateway,
  SpeechGateway,
  type GatewayLimits,
  type ModelFactory,
  createLanguageModel,
} from '@/modules/ai';
import {
  AuthService,
  PwnedPasswordsCheck,
  SignUpService,
  SupabaseAuthProvider,
  TurnstileBotCheck,
  seedPreferenceDefaults,
  type AuthDeps,
  type AuthProvider,
  type BotCheck,
  type LeakedPasswordCheck,
  type SecurityCodeMailer,
} from '@/modules/auth';
import {
  ChatService,
  SupabaseBroadcastPublisher,
  TurnEngine,
  noopPublisher,
  type EngineOptions,
  type LivePublisher,
} from '@/modules/chat';
import { ChannelService, type ChannelDeps, type TelegramTransport } from '@/modules/channels';
import { CoordinatorService } from '@/modules/coordinator';
import { DocumentService } from '@/modules/documents';
import { HomeService } from '@/modules/home';
import { KbService } from '@/modules/kb';
import { MeetingService } from '@/modules/meetings';
import { MemberService } from '@/modules/members';
import {
  NotificationService,
  fillTemplate,
  type ChannelAdapter,
  type ExternalChannel,
  type TemplateKey,
} from '@/modules/notifications';
import {
  ActivityLogService,
  DataRightsService,
  RetentionService,
  TransferNoticeService,
  TrashService,
  renderPdf,
} from '@/modules/privacy';
import { ReportService } from '@/modules/reports';
import { MemoryService, memoryBlock } from '@/modules/memory';
import { RetrievalService } from '@/modules/retrieval';
import { SchedulerService } from '@/modules/scheduler';
import { SettingsService } from '@/modules/settings';
import { SpeechService } from '@/modules/speech';
import { PlatformAiService } from '@/modules/platform-ai';
import {
  KnowledgeAccessService,
  StaffService,
  dailySummaryMail,
  type AccountStateNotice,
  type AddOnNotice,
  type AgentSwapNotice,
  type PlanNotice,
  type LoginStateNotice,
} from '@/modules/staff';
import {
  StaffAuthService,
  StaffTeamService,
  type StaffAlert,
  type StaffRequestMeta,
} from '@/modules/staff-auth';
import { TrainingService } from '@/modules/training';
import { UsageAlerts, UsageService } from '@/modules/usage';
import { WebSearch, searchProvidersFromEnv, type SearchProvider } from '@/modules/web';

import { errorSink } from './error-sink';

/**
 * Composition root: wires modules to their adapters. Route handlers and pages get services from here;
 * tests replace the whole container with fakes (setContainerForTests).
 */
export interface Container {
  env: ServerEnv;
  /** The tenant connection (`msq_app`): every query runs in the request's or job's account context (CR-020 C1). */
  db: Db;
  /** CR-020 C1: login-level tables (sessions, challenges, codes, lockouts, rate limits), role `msq_global`. */
  globalDb: GlobalDb;
  clock: Clock;
  auth: AuthService;
  /** CR-020 C2: free sign-up (API-130, API-131) and the account menu, switch and settings (API-135..137, 146, 147). */
  signUp: SignUpService;
  accounts: AccountService;
  /** CR-020 C7: delete and restore an account or a login. */
  deletion: DeletionService;
  /** CR-020 C2b: members, invitations and ownership (API-139, 140, 148..158). */
  members: MemberService;
  /** CR-020 C3: the sign-in of the platform staff (API-198..203, 214..217, 221, 222) and their account pages (API-167..172, 204). */
  staffAuth: StaffAuthService;
  staffTeam: StaffTeamService;
  staff: StaffService;
  /** ADR-028: the platform owner opens a customer's knowledge (API-174..177). */
  staffKnowledge: KnowledgeAccessService;
  /** CR-023 (RULE-114): the agents of the platform, for the admin portal (API-187..192, 212, 213, 240). */
  catalogue: CatalogueService;
  catalogueTraining: CatalogueTrainingService;
  agentTest: AgentTestService;
  /** CR-022 (RULE-142, RULE-113): the platform's own AI connections; only the admin host uses them. */
  platformAi: PlatformAiService;
  settings: SettingsService;
  notices: TransferNoticeService;
  ai: AiConnectionService;
  agents: AgentService;
  gateway: ModelGateway;
  engine: TurnEngine;
  chat: ChatService;
  documents: DocumentService;
  kb: KbService;
  memory: MemoryService;
  training: TrainingService;
  trash: TrashService;
  web: WebSearch;
  retrieval: RetrievalService;
  jobs: JobRunner;
  notifications: NotificationService;
  usage: UsageAlerts;
  /** Slice 9: usage dashboard and price table (API-024, API-025). */
  usageStats: UsageService;
  /** CR-042 (RULE-185): the numbers on Home. */
  home: HomeService;
  retention: RetentionService;
  /** Slice 9: export and delete everything (API-102..104), security activity log (API-105). */
  dataRights: DataRightsService;
  activityLog: ActivityLogService;
  coordinator: CoordinatorService;
  /** CR-035 (ADR-049): the person's own calendars at Microsoft and Google, and the cards they confirm. */
  apps: AppService;
  meetings: MeetingService;
  /** CR-037: the storage of the plan and how much of it is used. */
  storage: StorageService;
  speech: SpeechService;
  reports: ReportService;
  scheduler: SchedulerService;
  channels: ChannelService;
  /** CR-036 (ADR-050): the same service for Microsoft Teams, and the check of who calls its webhook. */
  teams: ChannelService;
  teamsVerifier: TeamsVerifier | null;
  /** Salt for hashes of people in the messaging channels. */
  hashSalt: string;
}

/** Background task runner: Next.js `after()` in the app; tracked and awaited in tests. */
export type BackgroundScheduler = (task: () => Promise<void>) => void;

export interface ContainerParts {
  env: ServerEnv;
  /** Tenant connection (`msq_app`). */
  db: Db;
  /** CR-020 C1 (ADR-022 §1): the system connection for the named platform steps (job claims, due sweeps). */
  systemDb: SystemDb;
  /** CR-020 C1: the global connection for the sign-in service and rate limits. */
  globalDb: GlobalDb;
  /** CR-020 C3 (ADR-027): the staff connection; undefined = the account pages of the admin portal answer 503. */
  staffDb: StaffDb | undefined;
  clock: Clock;
  keyring: Keyring;
  authProvider: AuthProvider;
  fetch: typeof fetch;
  /** Tests: fake AI models, retry timing, live publisher, scheduler and engine timings. */
  modelFactory?: ModelFactory;
  sleep?: (ms: number) => Promise<void>;
  gatewayLimits?: Partial<GatewayLimits>;
  live?: LivePublisher;
  schedule?: BackgroundScheduler;
  /**
   * CR-017: the mail adapter for e-mailed one-time codes. Default: Resend when configured, otherwise none (every
   * code then fails with 503 EMAIL_CODE_NOT_SENT; never a password-only fallback). Tests pass a fake that keeps
   * the messages, the only place a test may read a code (RULE-094).
   */
  codeMailer?: SecurityCodeMailer | null;
  /** CR-020 C2 tests: a fake bot check; null = not configured (sign-up closed). Default: Turnstile from the environment. */
  botCheck?: BotCheck | null;
  /** CR-017 B3 tests: a fake leaked-password list (default: the Pwned Passwords range API through `fetch`). */
  leakedPasswords?: LeakedPasswordCheck;
  /** CR-018 tests: password-save timings (retries, first background check, polling); defaults in AuthService. */
  passwordSave?: AuthDeps['passwordSave'];
  /** Tests: fake channel adapters (replace the ones built from the environment) and runner timings. */
  channelAdapters?: Partial<Record<ExternalChannel, ChannelAdapter>>;
  /** Tests: Telegram transport (fake Bot API); null = Telegram not configured. Default from the environment. */
  telegramTransport?: TelegramTransport | null;
  /** Tests: Teams transport; null = Teams not configured. Default from the environment. */
  teamsTransport?: TelegramTransport | null;
  runnerOptions?: Partial<RunnerOptions>;
  /** Tests: run claimed jobs in this process even when JOB_HMAC_SECRET is set (no HTTP dispatch). */
  inProcessJobs?: boolean;
  engineOptions?: Partial<EngineOptions>;
  /** Tests: in-memory object storage (null = not configured); default from the environment (STORAGE_PROVIDER). */
  objectStore?: ObjectStore | null;
  /** Tests: fake search services and a shorter lookup time limit. */
  searchProviders?: SearchProvider[];
  webTimeoutMs?: number;
}

/** Runs work after the HTTP response is sent (ADR-007: jobs created by a request start at once). */
const afterResponse: BackgroundScheduler = (task) => {
  try {
    after(async () => {
      try {
        await task();
      } catch (error) {
        logger.error({ event: 'jobs.background_failed', errorType: (error as Error).name });
      }
    });
  } catch {
    // Outside a request scope: the job stays queued and the next tick (≤ 15 s) runs it.
    logger.info({ event: 'jobs.start_deferred' });
  }
};

/** API-109 call for a claimed job, signed like the tick (its own function invocation, ≤ 300 s). */
function httpDispatcher(
  env: ServerEnv,
  fetchImpl: typeof fetch,
  clock: Clock,
  schedule: BackgroundScheduler,
) {
  const secret = env.JOB_HMAC_SECRET as string;
  const base = (env.NEXT_PUBLIC_APP_URL as string).replace(/\/+$/, '');
  return (claim: { jobId: string; lockToken: string }) =>
    schedule(async () => {
      const body = JSON.stringify({ lockToken: claim.lockToken });
      await fetchImpl(`${base}/api/v1/internal/jobs/${claim.jobId}/run`, {
        method: 'POST',
        headers: signedHeaders(secret, body, clock.now()),
        body,
        cache: 'no-store',
        // The run goes on in its own invocation; the tick only waits for it to be accepted.
        signal: AbortSignal.timeout(10_000),
      }).catch(() => logger.warn({ event: 'jobs.dispatch_unconfirmed', jobId: claim.jobId }));
    });
}

/** Key for chat confirmation tokens, derived from the server key (never the key itself). */
function confirmKey(env: ServerEnv): Buffer {
  return createHmac('sha256', env.APP_KEK ?? 'msq-local-development-key')
    .update('msq-confirm-token-v1')
    .digest();
}

/** RULE-132: what the owner of a trial account reads. */
const TRIAL_TEMPLATES: Record<TrialStage, TemplateKey> = {
  three_days: 'trialEndsInThreeDays',
  one_day: 'trialEndsInOneDay',
  ended: 'trialEnded',
};

const DEV_HASH_SALT = 'msq-local-development-salt';

/** Provider names shown in alerts. */
const PROVIDER_LABELS: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google',
  openrouter: 'OpenRouter',
  groq: 'Groq',
  openai_compatible: 'OpenAI-compatible',
};

/** US-004: one owner alert when a connection becomes invalid or out of credit (chat or speech). */
function gatewayAlert(notifications: NotificationService, clock: Clock) {
  return async (
    accountId: string,
    connection: { id: string; provider: string },
    status: 'invalid' | 'out_of_credit',
  ) => {
    await notifications.notify({
      accountId,
      type: 'system_alert',
      template: status === 'invalid' ? 'connectionInvalid' : 'connectionOutOfCredit',
      params: { provider: PROVIDER_LABELS[connection.provider] ?? connection.provider },
      link: '/settings/ai',
      dedupeKey: `connection:${connection.id}:${status}:${clock.now().toISOString().slice(0, 10)}`,
    });
  };
}

export function buildContainer(parts: ContainerParts): Container {
  const { env, db, clock, keyring, systemDb, globalDb, staffDb } = parts;
  // CR-020 C3 (RULE-125, ADR-033 §2): the login connection writes the entry, so an error before sign-in counts too.
  setErrorSink(errorSink(globalDb, clock));
  const upstreamOrigin = e2eUpstreamOrigin(env);
  // ADR-011: one Resend adapter for notifications (queued, retried) and, CR-017, security codes (sent at once).
  const resend =
    env.RESEND_API_KEY && env.EMAIL_FROM
      ? new ResendEmailAdapter({
          apiKey: env.RESEND_API_KEY,
          from: env.EMAIL_FROM,
          fetch: parts.fetch,
          upstreamOrigin,
        })
      : null;
  const codeMailer = (parts.codeMailer === undefined ? resend : parts.codeMailer) ?? undefined;
  /** CR-020 C2b: a security alert of a login that has no account, by e-mail (`identity.login_activity` keeps the event). */
  const loginAlert = async (
    userId: string,
    template: TemplateKey,
    key: string,
    params?: Record<string, number>,
  ): Promise<void> => {
    const [login] = await globalDb.query<{ email_norm: string }>(
      `select email_norm from identity.login where user_id = $1`,
      [userId],
    );
    if (!login) return;
    const { language } = await auth.preferences(userId);
    const t = messagesFor(language);
    const sent = await codeMailer?.sendServiceMail({
      to: login.email_norm,
      language,
      subject: t.notificationTemplates[template].title,
      paragraphs: [fillTemplate(t.notificationTemplates[template].body, params)],
      footer: t.memberMails.footer,
      idempotencyKey: sha256Hex(key).slice(0, 40),
    });
    if (!sent?.ok) logger.warn({ event: 'auth.login_alert_not_sent' });
  };
  const auth = new AuthService({
    // CR-020 C1: the sign-in service works on login-level tables before any account context exists.
    db: globalDb,
    clock,
    keyring,
    provider: parts.authProvider,
    hashSalt: env.IP_HASH_SALT ?? DEV_HASH_SALT, // required on deployments (env.ts DEPLOYMENT_REQUIRED)
    idleMinutes: env.SESSION_IDLE_MINUTES,
    maxSessionHours: env.SESSION_MAX_HOURS,
    codeMailer,
    // CR-017 B3 (RULE-092, Q-17): the app's own leaked-password check (Pwned Passwords range API, k-anonymity: only
    // 5 hex characters of the SHA-1 leave the server). The e2e build points it at the fake stack.
    leakedPasswords:
      parts.leakedPasswords ?? new PwnedPasswordsCheck({ fetch: parts.fetch, baseUrl: upstreamOrigin }),
    // CR-017 B3 (RULE-095, TC-354): the forgot-password lookup and e-mail run after the answer.
    runAfterResponse: (task) => (parts.schedule ?? afterResponse)(task),
    // CR-018 (RULE-099): the save-check timings are the defaults of AuthService (P); the e2e build (fake identity
    // provider, a tick every second) shortens them so the "couldn't confirm yet" path finishes within a test.
    passwordSave:
      parts.passwordSave ??
      (upstreamOrigin
        ? { callTimeoutMs: 2_000, retryDelaysMs: [200, 200], firstCheckMs: 2_000, pollSeconds: 1 }
        : undefined),
    // CR-017: security alerts that are not the owner's authenticator switch (that one sends none, Q-12): a factor
    // found at the provider while the app is off (EC-118), "on" without a factor (EC-119), and what the Supabase
    // Send Email Hook reports (API-123). In-app always; e-mail forced where asked (retried delivery job).
    // CR-020 C1: the alert is written on the tenant connection in the login's account context, after the sign-in
    // transaction (the global connection) has finished; a failure is logged, never shown to the person.
    // Inside a sign-in transaction the alert follows it (scheduled); without one it is written at once.
    notifySecurityAlert: async ({ accountId, userId, template, params, dedupeKey, email }, tx) => {
      const write = async () => {
        // CR-020 C2b: a login without an account has no alerts list; what would be e-mailed is e-mailed.
        if (!accountId) {
          if (email) await loginAlert(userId, template, dedupeKey, params);
          return;
        }
        await withAccountContext({ accountId, userId, actor: 'member' }, async () => {
          await notifications.notify({
            accountId,
            type: 'system_alert',
            template,
            params,
            link: '/settings',
            dedupeKey,
            ...(email ? { forceChannels: ['email' as const] } : { channels: [] }),
          });
        });
      };
      if (tx) (parts.schedule ?? afterResponse)(write);
      else await write();
    },
  });
  const botCheck =
    parts.botCheck !== undefined
      ? parts.botCheck
      : env.TURNSTILE_SECRET_KEY
        ? new TurnstileBotCheck({ secretKey: env.TURNSTILE_SECRET_KEY, fetch: parts.fetch, upstreamOrigin })
        : null;
  const signUp = new SignUpService({
    db: globalDb,
    clock,
    provider: parts.authProvider,
    auth,
    botCheck: botCheck ?? undefined,
    codeMailer,
    runAfterResponse: (task) => (parts.schedule ?? afterResponse)(task),
    assertInvitation: (token, email) => members.assertUsableBy(token, email),
    finish: async (input) => {
      const { accountId, joined, trialEndsAt } = await finishSignUp(systemDb, input);
      if (joined) members.joined(joined.accountId, joined.invitedBy, joined.email);
      if (accountId && trialEndsAt)
        notifyAccountOwner({ accountId, ownerUserId: input.userId, state: 'active', trialEndsAt });
      return { accountId };
    },
  });
  const accounts = new AccountService({
    db,
    clock,
    auth,
    createAccount: createAccountForLogin(systemDb),
    invitationsOf: (userId) => members.invitationsOf(userId),
    seats: () => members.seatNumbers(),
    activity: (tx, accountId, event, meta, metadata) => auth.activity(tx, accountId, event, meta, metadata),
  });
  const deletionMail = {
    auth,
    mailer: codeMailer,
    appUrl: env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
  };
  const deletion = new DeletionService({
    ...deletionMail,
    db,
    globalDb,
    clock,
    activity: (tx, accountId, event, meta, metadata) => auth.activity(tx, accountId, event, meta, metadata),
    after: (work) => (parts.schedule ?? afterResponse)(work),
  });
  // CR-020 C2b (US-107, US-108): members, invitations and ownership. A notice for another member is written in that
  // member's own context, after the change; it never fails the change.
  const members: MemberService = new MemberService({
    db,
    globalDb,
    clock,
    auth,
    mailer: codeMailer,
    appUrl: env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',
    activity: (tx, accountId, event, meta, metadata) => auth.activity(tx, accountId, event, meta, metadata),
    notifySelf: (tx, { accountId, template, dedupeKey }) =>
      notifications.notify(
        { accountId, type: 'system_alert', template, link: '/settings/members', dedupeKey, channels: [] },
        tx,
      ),
    notifyMember: ({ accountId, userId, template, params, link, email }) =>
      (parts.schedule ?? afterResponse)(async () => {
        try {
          await withAccountContext({ accountId, userId, actor: 'member' }, () =>
            notifications.notify({
              accountId,
              type: 'system_alert',
              template,
              params,
              link,
              dedupeKey: `${template}:${crypto.randomUUID()}`,
              ...(email ? { forceChannels: ['email' as const] } : { channels: [] }),
            }),
          );
        } catch (error) {
          logger.error({ event: 'members.notice_failed', errorType: (error as Error).name });
        }
      }),
  });
  // CR-020 C3 (ADR-038 §3, ADR-042): staff have their own passwords, authenticator apps and mails.
  const staffAlert = (to: string, alert: StaffAlert, { locale }: StaffRequestMeta) =>
    (parts.schedule ?? afterResponse)(async () => {
      const t = messagesFor(locale).staffMails;
      const sent = await codeMailer?.sendServiceMail({
        to,
        language: locale,
        subject: t[alert].subject,
        paragraphs: [t[alert].body, t.notYou],
        footer: t.footer,
        idempotencyKey: crypto.randomUUID(),
      });
      if (!sent?.ok) logger.warn({ event: 'staff.alert_not_sent', alert });
    });
  /** An address of the portal for an e-mail; none when the portal has no host of its own. */
  const portalUrl = (path: string): string | null => {
    const scheme = env.NEXT_PUBLIC_APP_URL?.startsWith('http://') ? 'http' : 'https';
    return env.ADMIN_HOST ? `${scheme}://${env.ADMIN_HOST}${path}` : null;
  };
  const staffAuth = new StaffAuthService({
    db: globalDb,
    clock,
    keyring,
    sleep: parts.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms))),
    platformOwnerStaffId: env.PLATFORM_OWNER_STAFF_ID,
    passwordReasons: (password) => auth.newPasswordReasons(password),
    sendSetupCode: async ({ to, code, expiresAt, locale, idempotencyKey }) => {
      const mail = { to, code, expiresAt, language: locale, idempotencyKey };
      const sent = await codeMailer
        ?.sendSecurityCode({ ...mail, purpose: 'staff_setup', timeZone: DEFAULT_TIME_ZONE })
        .catch(() => ({ ok: false as const }));
      return sent?.ok ?? false;
    },
    sendResetCode: ({ to, code, expiresAt, locale, idempotencyKey }) =>
      (parts.schedule ?? afterResponse)(async () => {
        const mail = { to, code, expiresAt, language: locale, idempotencyKey };
        const sent = await codeMailer
          ?.sendSecurityCode({ ...mail, purpose: 'staff_reset', timeZone: DEFAULT_TIME_ZONE })
          .catch(() => ({ ok: false as const }));
        if (!sent?.ok) logger.warn({ event: 'staff.reset_code_not_sent' });
      }),
    sendAlert: staffAlert,
  });
  const staffTeam = new StaffTeamService({
    db: globalDb,
    clock,
    staffAuth,
    sendLink: async ({ to, kind, token, locale }) => {
      const t = messagesFor(locale).staffMails;
      const url = portalUrl(`/${locale}/setup/${token}`);
      if (!url) return false;
      const sent = await codeMailer
        ?.sendServiceMail({
          to,
          language: locale,
          subject: t[kind].subject,
          paragraphs: [t[kind].body, t.linkLife],
          link: { label: t.openLink, url },
          footer: t.footer,
          idempotencyKey: crypto.randomUUID(),
        })
        .catch(() => ({ ok: false as const }));
      return sent?.ok ?? false;
    },
  });
  /**
   * RULE-120, EC-210: the owner of the account hears about it. Activated: in the app and by e-mail, with the last day of
   * the trial. Deactivated: by e-mail only, because nobody can open the account.
   */
  const accountStateNotice = async (notice: AccountStateNotice): Promise<void> => {
    const { accountId, ownerUserId: userId } = notice;
    const { language, timeZone } = await auth.preferences(userId);
    if (notice.state === 'deactivated') {
      const t = messagesFor(language).staffMails;
      const sent = await codeMailer?.sendServiceMail({
        to: notice.ownerEmail,
        language,
        subject: t.accountDeactivated.subject,
        paragraphs: [
          notice.accountName
            ? t.accountDeactivated.bodyOrganization.replace('{organization}', () => notice.accountName ?? '')
            : t.accountDeactivated.body,
          t.accountDeactivated.contact,
        ],
        footer: messagesFor(language).memberMails.footer,
        idempotencyKey: crypto.randomUUID(),
      });
      if (!sent?.ok) logger.warn({ event: 'staff.account_notice_not_sent' });
      return;
    }
    const { trialEndsAt } = notice;
    await withAccountContext({ accountId, userId, actor: 'member' }, () =>
      notifications.notify({
        accountId,
        type: 'system_alert',
        template: trialEndsAt ? 'accountActivatedTrial' : 'accountActivated',
        params: trialEndsAt ? { date: formatDateTime(trialEndsAt, language, timeZone) } : {},
        link: '/',
        dedupeKey: `account-activated:${crypto.randomUUID()}`,
        forceChannels: ['email'],
      }),
    );
  };
  const notifyAccountOwner = (notice: AccountStateNotice) =>
    (parts.schedule ?? afterResponse)(async () => {
      try {
        await accountStateNotice(notice);
      } catch (error) {
        logger.error({ event: 'staff.account_notice_failed', errorType: (error as Error).name });
      }
    });
  /** RULE-146: the owner and the admins of an account hear that one of their agents was exchanged. */
  const notifySwap = (notices: AgentSwapNotice[]) =>
    (parts.schedule ?? afterResponse)(async () => {
      for (const { accountId, userId, old, new: added } of notices) {
        try {
          const { language } = await auth.preferences(userId);
          await withAccountContext({ accountId, userId, actor: 'member' }, () =>
            notifications.notify({
              accountId,
              type: 'system_alert',
              template: 'agentSwapped',
              params: { old: old[language], new: added[language] },
              link: '/agents',
              dedupeKey: `agent-swapped:${crypto.randomUUID()}`,
              forceChannels: ['email'],
            }),
          );
        } catch (error) {
          logger.error({ event: 'staff.swap_notice_failed', errorType: (error as Error).name });
        }
      }
    });
  /** API-207: the owner of the account hears that it has a plan, and until when. */
  const notifyPlan = ({ accountId, userId, plan, endsAt }: PlanNotice) =>
    (parts.schedule ?? afterResponse)(async () => {
      try {
        const { language, timeZone } = await auth.preferences(userId);
        await withAccountContext({ accountId, userId, actor: 'member' }, () =>
          notifications.notify({
            accountId,
            type: 'system_alert',
            template: endsAt ? 'planGivenUntil' : 'planGiven',
            params: {
              plan: plan[language],
              ...(endsAt ? { date: formatDateTime(endsAt, language, timeZone) } : {}),
            },
            link: '/',
            dedupeKey: `plan-given:${crypto.randomUUID()}`,
            forceChannels: ['email'],
          }),
        );
      } catch (error) {
        logger.error({ event: 'staff.plan_notice_failed', errorType: (error as Error).name });
      }
    });
  /** API-208: who has the add-on hears it; the owner of a team also hears what one member got. */
  const notifyAddOn = (notice: AddOnNotice) =>
    (parts.schedule ?? afterResponse)(async () => {
      const { id, accountId, ownerUserId, memberUserId, kind, quantity, expiresAt } = notice;
      const own = memberUserId ?? ownerUserId;
      const told = [
        { userId: own, template: memberUserId ? ('addOnPlace' as const) : ('addOnAccount' as const) },
        ...(ownerUserId === own ? [] : [{ userId: ownerUserId, template: 'addOnMember' as const }]),
      ];
      for (const { userId, template } of told) {
        if (!userId) continue;
        try {
          const { language, timeZone } = await auth.preferences(userId);
          const amount = new Intl.NumberFormat(intlLocaleOf(language)).format(quantity);
          await withAccountContext({ accountId, userId, actor: 'member' }, () =>
            notifications.notify({
              accountId,
              type: 'system_alert',
              template,
              params: {
                what: messagesFor(language).addOnNames[kind].replace('{amount}', amount),
                date: formatDateTime(expiresAt, language, timeZone),
              },
              link: memberUserId ? '/settings/members' : '/usage',
              dedupeKey: `add-on:${id}:${template}`,
              forceChannels: ['email'],
            }),
          );
        } catch (error) {
          logger.error({ event: 'staff.add_on_notice_failed', errorType: (error as Error).name });
        }
      }
    });
  /** RULE-123: the person hears it by e-mail, because nobody can sign in with a deactivated login. */
  const notifyLogin = ({ userId, email, state }: LoginStateNotice) =>
    (parts.schedule ?? afterResponse)(async () => {
      const { language } = await auth.preferences(userId);
      const t = messagesFor(language);
      const text = t.staffMails[state === 'deactivated' ? 'loginDeactivated' : 'loginActivated'];
      const sent = await codeMailer
        ?.sendServiceMail({
          to: email,
          language,
          subject: text.subject,
          paragraphs: [
            text.body,
            ...(state === 'deactivated' ? [t.staffMails.accountDeactivated.contact] : []),
          ],
          footer: t.memberMails.footer,
          idempotencyKey: crypto.randomUUID(),
        })
        .catch(() => ({ ok: false as const }));
      if (!sent?.ok) logger.warn({ event: 'staff.login_notice_not_sent' });
    });
  const staff = new StaffService({
    db: staffDb,
    notifyOwner: notifyAccountOwner,
    notifySwap,
    notifyPlan,
    notifyAddOn,
    notifyLogin,
    clock,
  });
  /** ADR-029 (D-W2): which agent and what happened; the instructions are read in the portal only. */
  const notifyCatalogue = ({ kind, to, locale, agent, agentId }: CatalogueNotice) =>
    (parts.schedule ?? afterResponse)(async () => {
      const t = messagesFor(locale).staffMails;
      const text = t[`catalogue_${kind}`];
      const named = (line: string) => line.replace('{agent}', () => agent[locale]);
      const link = portalUrl(`/${locale}/admin/agents/${agentId}`);
      const sent = await codeMailer?.sendServiceMail({
        to,
        language: locale,
        subject: named(text.subject),
        paragraphs: [named(text.body), ...(link ? [link] : [])],
        footer: t.catalogueFooter,
        idempotencyKey: crypto.randomUUID(),
      });
      if (!sent?.ok) logger.warn({ event: 'staff.catalogue_notice_not_sent', kind });
    });
  const catalogue = new CatalogueService({ db: staffDb, notify: notifyCatalogue });
  const platformAi = new PlatformAiService({
    db: staffDb,
    keyring,
    fetch: parts.fetch,
    modelFactory: parts.modelFactory ?? createLanguageModel,
    upstreamOrigin,
  });
  const agentTest = new AgentTestService({ db: staffDb, platformAi });
  const notices = new TransferNoticeService({ db, clock, currentNoticeVersion: env.TRANSFER_NOTICE_VERSION });
  const agents = new AgentService({
    db,
    activity: (tx, accountId, event, meta, metadata) => auth.activity(tx, accountId, event, meta, metadata),
    providerSearch: async (accountId, model) =>
      (await gateway.resolveModel(accountId, model).catch(() => null))?.providerSearch ?? false,
  });
  // ADR-007 job runner. Handlers need the services below; they are filled in once those exist.
  const schedule = parts.schedule ?? afterResponse;
  const handlers: JobHandlers = {};
  const recurring: { name: string; run: () => Promise<unknown> }[] = [];
  const jobs: JobRunner = new JobRunner({
    db,
    system: systemDb,
    clock,
    handlers,
    recurring,
    start: (jobId) => schedule(async () => void (await jobs.runNow(jobId))),
    dispatch:
      env.JOB_HMAC_SECRET && env.NEXT_PUBLIC_APP_URL && !parts.inProcessJobs
        ? httpDispatcher(env, parts.fetch, clock, schedule)
        : (claim) => schedule(async () => void (await jobs.run(claim.jobId, claim.lockToken))),
    onDead: async (job) => {
      await notifications.notify({
        accountId: job.accountId,
        type: 'system_alert',
        template: 'jobFailed',
        params: { task: job.kind },
        dedupeKey: `job_dead:${job.id}`,
      });
    },
    options: parts.runnerOptions,
  });
  // ADR-012: Telegram Bot API transport (rate limits in Postgres, 429 retry_after) when the bot is configured.
  const sleep = parts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const telegramTransport: TelegramTransport | null =
    parts.telegramTransport !== undefined
      ? parts.telegramTransport
      : env.TELEGRAM_BOT_TOKEN
        ? new TelegramBotTransport({
            api: new TelegramBotApi({ token: env.TELEGRAM_BOT_TOKEN, fetch: parts.fetch, upstreamOrigin }),
            // CR-020 C1: send slots are bot-wide, not account data; replies to unlinked senders have no account.
            db: globalDb,
            clock,
            sleep,
          })
        : null;
  // CR-036 (ADR-050): Microsoft Teams, when our app at Microsoft's bot service is set up.
  const teamsApp =
    env.TEAMS_APP_ID && env.TEAMS_APP_SECRET && env.TEAMS_TENANT_ID
      ? { appId: env.TEAMS_APP_ID, appSecret: env.TEAMS_APP_SECRET, tenantId: env.TEAMS_TENANT_ID }
      : null;
  const teamsClient = { fetch: parts.fetch ?? fetch, now: () => clock.now(), upstreamOrigin };
  const teamsVerifier = teamsApp ? new TeamsVerifier({ appId: teamsApp.appId, ...teamsClient }) : null;
  const teamsTransport: TelegramTransport | null =
    parts.teamsTransport !== undefined
      ? parts.teamsTransport
      : teamsApp
        ? new TeamsTransport({
            connector: new TeamsConnector({ ...teamsApp, ...teamsClient }),
            db: globalDb,
            clock,
            sleep,
            appUrl: env.NEXT_PUBLIC_APP_URL,
          })
        : null;
  // The channel adapters need services created below (reports for the report text); they are resolved lazily.
  const channelsRef: { current?: ChannelService; teams?: ChannelService } = {};
  const adapters: Partial<Record<ExternalChannel, ChannelAdapter>> = {
    ...(resend ? { email: resend } : {}),
    ...(telegramTransport
      ? {
          telegram: {
            channel: 'telegram' as const,
            capabilities: { maxTextLength: 4_096, supportsButtons: true },
            send: (message, to) =>
              (channelsRef.current as ChannelService).notificationAdapter().send(message, to),
          } satisfies ChannelAdapter,
        }
      : {}),
    ...(teamsTransport
      ? {
          teams: {
            channel: 'teams' as const,
            capabilities: { maxTextLength: 20_000, supportsButtons: true },
            send: (message, to) =>
              (channelsRef.teams as ChannelService).notificationAdapter().send(message, to),
          } satisfies ChannelAdapter,
        }
      : {}),
    ...parts.channelAdapters,
  };
  // ADR-017: the same Realtime publisher sends `notification.created` (CR-016, FR-113).
  const live =
    parts.live ??
    (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SECRET_KEY
      ? new SupabaseBroadcastPublisher({
          url: env.NEXT_PUBLIC_SUPABASE_URL,
          secretKey: env.SUPABASE_SECRET_KEY,
          fetch: parts.fetch,
        })
      : noopPublisher);
  const notifications = new NotificationService({
    db,
    globalDb,
    clock,
    jobs,
    adapters,
    appUrl: env.NEXT_PUBLIC_APP_URL,
    portalUrl: portalUrl('') ?? undefined,
    live,
  });
  const usage = new UsageAlerts({ db, clock, notify: notifications.notify });
  const gateway = new ModelGateway({
    db,
    keyring,
    clock,
    fetch: parts.fetch,
    upstreamOrigin,
    modelFactory: parts.modelFactory,
    sleep: parts.sleep,
    limits: parts.gatewayLimits,
    afterUsage: (accountId) => usage.afterAiUsage(accountId),
    onConnectionProblem: gatewayAlert(notifications, clock),
  });
  const web = new WebSearch({
    db,
    clock,
    providers: parts.searchProviders ?? searchProvidersFromEnv(env, { fetch: parts.fetch, upstreamOrigin }),
    timeoutMs: parts.webTimeoutMs,
    afterLookup: (accountId, provider) => usage.afterWebLookup(accountId, provider),
  });
  // CR-032 (RULE-165): what each agent remembers about the person.
  const memory = new MemoryService({ db, clock, gateway, jobs });
  // CR-035 (ADR-049 §1): an app is offered only when our own registration at the provider is set up.
  const appsClient = { fetch: parts.fetch, upstreamOrigin };
  const apps = new AppService({
    db,
    clock,
    keyring,
    providers: {
      ...(env.MICROSOFT_APPS_CLIENT_ID && env.MICROSOFT_APPS_CLIENT_SECRET
        ? {
            microsoft: new MicrosoftApps({
              ...appsClient,
              clientId: env.MICROSOFT_APPS_CLIENT_ID,
              clientSecret: env.MICROSOFT_APPS_CLIENT_SECRET,
            }),
          }
        : {}),
      ...(env.GOOGLE_APPS_CLIENT_ID && env.GOOGLE_APPS_CLIENT_SECRET
        ? {
            google: new GoogleApps({
              ...appsClient,
              clientId: env.GOOGLE_APPS_CLIENT_ID,
              clientSecret: env.GOOGLE_APPS_CLIENT_SECRET,
            }),
          }
        : {}),
    },
    files: {
      get maxBytes() {
        return documents.maxBytes;
      },
      add: (accountId, input, bytes, onNew) => documents.addFile(accountId, input, bytes, onNew),
      get: (accountId, id) => documents.get(accountId, id),
      deleteStored: (keys) => documents.deleteStored(keys),
    },
    activity: (accountId, event, meta, metadata) => auth.activity(db, accountId, event, meta, metadata),
    notify: async (accountId, template, params, dedupeKey) => {
      await notifications.notify({
        accountId,
        type: 'system_alert',
        template,
        params,
        link: '/settings/apps',
        dedupeKey,
      });
    },
  });
  const retrieval = new RetrievalService({
    db,
    clock,
    gateway,
    web,
    memory: { recall: (...args) => memory.recall(...args), block: memoryBlock },
    apps,
    meetings: { tools: (context) => meetings.tools(context) },
    day: { tools: (context) => coordinator.cards.tools(context) },
  });
  const engine = new TurnEngine({
    db,
    gateway,
    agents,
    live,
    augmenter: retrieval,
    options: parts.engineOptions,
    // US-043: replies to a Telegram message go back to Telegram. CR-009 (RULE-078): then the owner's statements
    // are checked in the background (`kb.chat_check`), so the answer is never held up.
    onTurnFinished: async ({ accountId, turnId }) => {
      await channelsRef.current?.afterTurn(accountId, turnId);
      await channelsRef.teams?.afterTurn(accountId, turnId);
      await kb.afterTurn(accountId, turnId);
      await memory.afterTurn(accountId, turnId);
    },
  });
  const store =
    parts.objectStore === undefined
      ? objectStoreFromEnv(env, parts.fetch, e2eUpstreamOrigin(env))
      : parts.objectStore;
  // CR-008: the store's per-file limit (50 MB on Supabase Storage Free unless STORAGE_MAX_FILE_MB says otherwise).
  const storageMaxFileBytes = storageMaxFileBytesFor(env);
  const staffKnowledge = new KnowledgeAccessService({ db: staffDb, store, clock });
  const catalogueTraining = new CatalogueTrainingService({ db: staffDb, store, storageMaxFileBytes, clock });
  /** CR-037 (RULE-179): each person reads the notice in the own language and by the own channels. */
  const storage = new StorageService({
    db,
    tell: async (accountId, userId, level, use) => {
      const { language } = await auth.preferences(userId);
      const gb = (bytes: number) =>
        new Intl.NumberFormat(language, { maximumFractionDigits: 1, numberingSystem: 'latn' }).format(
          bytes / 1024 ** 3,
        );
      await withAccountContext({ accountId, userId, actor: 'member' }, () =>
        notifications.notify({
          accountId,
          type: 'system_alert',
          template: level === 100 ? 'storageFull' : 'storageAlmostFull',
          params: { used: gb(use.usedBytes), limit: gb(use.limitBytes ?? 0) },
          link: '/settings/plan',
          dedupeKey: `storage-${level}:${crypto.randomUUID()}`,
        }),
      );
    },
  });
  const documents: DocumentService = new DocumentService({
    db,
    clock,
    store,
    gateway,
    notices,
    jobs,
    storageMaxFileBytes,
    // CR-009 (FR-049): a ready knowledge file is added to knowledge by itself.
    onKnowledgeReady: (accountId: string, documentId: string): Promise<unknown> =>
      kb.fromDocument(accountId, { documentId }),
    onStored: (accountId) => storage.check(accountId),
  });
  const kb: KbService = new KbService({
    db,
    clock,
    gateway,
    jobs,
    documentSections: (accountId, id) => documents.knowledgeSource(accountId, id),
    documentAccess: (accountId, id) => documents.knowledgeAccess(accountId, id),
    // CR-009 (RULE-078): a decided question updates the card under its reply and its Telegram message.
    onChatDecision: async (accountId, { answerMessageId, threadId }) => {
      if (!answerMessageId) return;
      if (threadId) await chat.publishKnowledge(threadId, answerMessageId);
      await channelsRef.current?.refreshKnowledgeCard(accountId, answerMessageId);
      await channelsRef.teams?.refreshKnowledgeCard(accountId, answerMessageId);
    },
  });
  const chat = new ChatService({
    db,
    clock,
    gateway,
    notices,
    skills: () => agents.skills(),
    confirmKey: confirmKey(env),
    realtimeJwtSecret: env.SUPABASE_JWT_SECRET,
    jobs,
    notify: notifications.notify,
    deleteObjects: async (keys) => {
      for (const key of keys) await store?.delete(key).catch(() => undefined);
    },
    deleteObjectsNow: (keys) => deleteNow(store, keys),
    knowledgeCards: (accountId, messageIds) => kb.cards(accountId, messageIds),
    live,
  });
  const connectionProblem = gatewayAlert(notifications, clock);
  const speechGateway = new SpeechGateway({
    db,
    keyring,
    clock,
    fetch: parts.fetch,
    upstreamOrigin,
    sleep: parts.sleep,
    onConnectionProblem: connectionProblem,
    afterUsage: (accountId) => usage.afterAiUsage(accountId), // TD-033
  });
  const speech = new SpeechService({
    speech: speechGateway,
    notices,
    agents, // CR-015: enabled agents for the Arabic vocabulary hint
    ownerVocabulary: env.SPEECH_VOCABULARY_AR,
  });
  const coordinator = new CoordinatorService({
    db,
    clock,
    jobs,
    notify: notifications.notify,
    gateway,
    hasCoordinator: (accountId) => agents.hasCoordinator(accountId),
    calendar: apps,
  });
  const ownerZone = async (accountId: string) => {
    const [row] = await db.query<{ time_zone: string }>(
      `select coalesce((select app.current_time_zone()), time_zone) as time_zone from public.owner_settings where account_id = $1`,
      [accountId],
    );
    return row?.time_zone ?? 'Asia/Riyadh';
  };
  const meetings: MeetingService = new MeetingService({
    db,
    clock,
    store,
    storageMaxFileBytes,
    jobs,
    speech: speechGateway,
    assertSpeechReady: (accountId) => speech.assertReady(accountId),
    gateway,
    // ADR-008: the Coordinator agent's model writes the MoM draft (its assigned model, else the default; also without a
    // Coordinator, RULE-148).
    momModel: async (accountId) => {
      const [row] = await db.query<{ id: string }>(
        `select id from public.agent where account_id = $1 and is_coordinator and chosen_at is not null`,
        [accountId],
      );
      return row ? agents.modelFor(accountId, row.id) : null;
    },
    notify: notifications.notify,
    createTasks: async (tx, accountId, tasks) => {
      const ids: string[] = [];
      for (const t of tasks) {
        const created = await coordinator.createTask(
          accountId,
          {
            title: t.title,
            assignee: t.assignee,
            dueAt: t.dueAt ?? undefined,
            priority: 'medium',
            status: 'todo',
            sourceMeetingId: t.sourceMeetingId,
          },
          tx,
        );
        ids.push(created.id);
      }
      return ids;
    },
    ownerZone,
    storage,
    linkOf: (id, language) =>
      `${(env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000').replace(/\/+$/, '')}/${language}/meetings/${id}`,
  });
  const trash = new TrashService({
    db,
    clock,
    purge: [
      (a) => chat.purgeTrash(a),
      (a) => kb.purgeExpired(a),
      (a) => documents.purgeExpired(a),
      (a) => coordinator.purgeExpired(a),
      (a) => meetings.purgeExpired(a),
      (a) => reports.purgeExpired(a),
    ],
    restore: {
      kb_item: (a, id) => kb.restore(a, id),
      document: (a, id, options) => documents.restore(a, id, options),
      note: (a, id) => coordinator.restoreNote(a, id),
      task: (a, id) => coordinator.restoreTask(a, id),
      meeting: (a, id) => meetings.restore(a, id),
      report: (a, id) => reports.restore(a, id),
    },
    deleteNow: {
      thread: (a, id) => chat.deleteTrashed(a, id),
      kb_item: (a, id) => kb.deleteTrashed(a, id),
      document: (a, id) => documents.deleteTrashed(a, id),
      note: (a, id) => coordinator.deleteTrashed(a, 'note', id),
      task: (a, id) => coordinator.deleteTrashed(a, 'task', id),
      meeting: (a, id) => meetings.deleteTrashed(a, id),
      report: (a, id) => reports.deleteTrashed(a, id),
    },
    restoreThread: async (a, id) => {
      await chat.restoreThread(a, id, 'en'); // API-115 needs only the outcome, not the thread
    },
  });
  const dataRights = new DataRightsService({
    db,
    clock,
    store,
    storageMaxFileBytes,
    jobs,
    notify: notifications.notify,
    activity: (tx, accountId, event, metadata) => auth.activity(tx, accountId, event, null, metadata),
    resetDefaults: async (tx, accountId, uiLanguage, parts) => {
      if (parts.preferences) await seedPreferenceDefaults(tx, accountId, uiLanguage);
      if (parts.agents) await AgentService.resetSettings(tx, accountId);
    },
  });
  const retention = new RetentionService({
    checkStorage: (accountId) => storage.check(accountId),
    db,
    system: systemDb,
    clock,
    store,
    nightlySteps: [
      { name: 'chat_retention', run: (a) => chat.applyRetention(a) }, // RULE-018
      { name: 'trash', run: (a) => trash.purgeExpired(a) }, // RULE-008 / RULE-064
      { name: 'decided_proposals', run: (a) => kb.purgeDecidedProposals(a) }, // RULE-072
      { name: 'notifications', run: (a) => notifications.purgeOld(a) }, // RULE-072
      { name: 'exports', run: (a) => dataRights.expireExports(a) }, // RULE-063: 7 days
      { name: 'deletion_sweep', run: (a) => dataRights.sweepIncompleteDeletions(a) }, // RULE-062, TD-047
      { name: 'telegram', run: (a) => (channelsRef.current as ChannelService).purgeOld(a) }, // queue, codes, update ids
      { name: 'auth_email_codes', run: (a) => auth.purgeExpiredEmailCodes(a), accountWide: true }, // CR-017 (P): 24 h after expiry
    ],
    hourlySteps: [
      { name: 'ownership_offers', run: (a) => members.expireOffers(a), accountWide: true }, // EC-194
      { name: 'proposal_expiry', run: (a) => kb.expireProposals(a) }, // RULE-024
      // TD-067: open Telegram knowledge cards show their expired lines (after the expiry above).
      {
        name: 'telegram_kb_cards',
        run: (a) => (channelsRef.current as ChannelService).expireKnowledgeCards(a),
      },
      { name: 'teams_kb_cards', run: (a) => (channelsRef.teams as ChannelService).expireKnowledgeCards(a) },
    ],
  });
  // Slice 7: scheduled tracking (US-028..US-031) and the daily report (US-026, US-027).
  const scheduler = new SchedulerService({
    db,
    clock,
    jobs,
    notify: notifications.notify,
    gateway,
    web,
    agents: {
      get: (accountId, agentId) => agents.get(accountId, agentId),
      systemPrompt: (accountId, agentId, language) => agents.systemPrompt(accountId, agentId, language),
      confidentialText: (accountId, agentId) => agents.confidentialText(accountId, agentId),
      modelFor: (accountId, agentId) => agents.modelFor(accountId, agentId),
      webSearch: (accountId, agentId) => agents.webSearch(accountId, agentId),
    },
    hardStopActive: (accountId) => usage.hardStopActive(accountId),
  });
  const reports = new ReportService({
    db,
    clock,
    jobs,
    notify: notifications.notify,
    gateway,
    sources: {
      chat: (accountId, from, to) => chat.activity(accountId, from, to),
      coordinator: (accountId) => coordinator.reportItems(accountId),
      stale: (accountId) => kb.staleItems(accountId),
      results: (accountId, from, to) => scheduler.finishedRuns(accountId, from, to),
    },
    propose: async (accountId, reportId, number, p) => {
      await kb.propose(accountId, {
        kind: 'kb_item',
        origin: 'daily_report',
        text: p.text,
        title: null,
        scope: p.scope,
        agentIds: p.agentIds,
        targetAgentId: null,
        sourceThreadId: p.sourceThreadId,
        sourceRef: null,
        validUntil: null,
        dailyReportId: reportId,
        number,
      });
    },
    proposals: (accountId, reportId) => kb.reportProposals(accountId, reportId),
    askedInChat: (accountId, texts) => kb.askedInChat(accountId, texts),
    hardStopActive: (accountId) => usage.hardStopActive(accountId),
    pdf: renderPdf,
  });
  // Slice 8: Telegram (US-041, US-043, US-045; ADR-012, ADR-015).
  const channelDeps = {
    db,
    globalDb,
    clock,
    keyring,
    jobs,
    appUrl: env.NEXT_PUBLIC_APP_URL,
    hashSalt: env.IP_HASH_SALT ?? DEV_HASH_SALT,
    schedule,
    activity: (tx, accountId, event, metadata) => auth.activity(tx, accountId, event, null, metadata),
    notify: notifications.notify,
    chat,
    hasCoordinator: (accountId) => agents.hasCoordinator(accountId),
    coordinator,
    reports,
    kb,
    scheduler,
    gateway,
  } satisfies Omit<ChannelDeps, 'channel' | 'transport' | 'botUsername'>;
  const channels = new ChannelService({
    ...channelDeps,
    channel: 'telegram',
    transport: telegramTransport,
    botUsername: env.TELEGRAM_BOT_USERNAME,
  });
  // CR-036 (RULE-173): the same rules for Microsoft Teams.
  const teams = new ChannelService({
    ...channelDeps,
    channel: 'teams',
    transport: teamsTransport,
    botUsername: env.TEAMS_APP_ID,
  });
  channelsRef.current = channels;
  channelsRef.teams = teams;
  // CR-020 C1: the system step finds the accounts with due work; each runs in its own account context.
  recurring.push(
    {
      name: 'daily_report',
      run: async () =>
        forEachContext('daily_report', await dailyReportAccounts(systemDb), () => reports.materialiseDue()),
    },
    {
      name: 'scheduled_tasks',
      run: async () =>
        forEachContext('scheduled_tasks', await dueTaskOwners(systemDb, clock.now()), () =>
          scheduler.materialiseDue(),
        ),
    },
  );
  recurring.push({ name: 'error_log', run: () => groupErrors(systemDb, clock.now()) });
  // CR-020 C2 (RULE-101, W-C2b): the tick comes often, the clean-up of unfinished sign-ups runs once an hour.
  recurring.push({
    name: 'sign_up_clean_up',
    run: async () => {
      const { allowed } = await consumeToken(
        globalDb,
        'system:sign-up-clean-up',
        RATE_LIMITS.signUpCleanUp,
        clock,
      );
      if (!allowed) return;
      await cleanUpSignUps(systemDb, parts.authProvider, clock.now());
      await cleanUpErrorLog(systemDb, clock.now()); // CR-020 C3 (RULE-125)
      await cleanUpStaffRecords(systemDb); // CR-020 C3 (RULE-117): ended staff sessions and links, audit after 2 years
      // CR-020 C2b: what the hourly run of an account does for its sign-ins, for logins without an account.
      await auth.resumePendingPasswordSaves(null);
      await auth.purgeExpiredEmailCodes(null);
      await cleanUpTrainingFiles(systemDb, store); // CR-023 (RULE-147): files that no version may use any more
    },
  });
  // RULE-132: once an hour; the key of the notice makes each word about one end date go out once.
  recurring.push({
    name: 'trial_reminders',
    run: async () => {
      const { allowed } = await consumeToken(
        globalDb,
        'system:trial-reminders',
        RATE_LIMITS.trialReminders,
        clock,
      );
      if (!allowed) return;
      const due = await trialReminders(systemDb, clock.now());
      await forEachContext('trial_reminders', due, async ({ accountId, userId }, { stage, ends_at }) => {
        const endsAt = new Date(ends_at);
        const { language, timeZone } = await auth.preferences(userId);
        await notifications.notify({
          accountId,
          type: 'system_alert',
          template: TRIAL_TEMPLATES[stage],
          params: { date: formatDateTime(endsAt, language, timeZone) },
          link: '/',
          dedupeKey: `trial:${stage}:${endsAt.toISOString()}`,
          forceChannels: ['email'],
        });
      });
    },
  });
  // CR-020 C7 (RULE-109, RULE-121, RULE-122): reminders before the end, then the deletion for good.
  recurring.push({
    name: 'deletions',
    run: async () => {
      const { allowed } = await consumeToken(globalDb, 'system:deletions', RATE_LIMITS.deletions, clock);
      if (!allowed) return;
      for (const due of await deletionReminders(systemDb, clock.now())) {
        const until = new Date(due.delete_after);
        const sent = await sendDeletionMail(deletionMail, {
          kind: 'reminder',
          to: due.email,
          userId: due.user_id,
          organization: due.organization,
          until,
          key: `deletion-reminder-${due.account_id}-${due.days}-${until.getTime()}`,
        });
        if (sent) await deletionReminderSent(systemDb, due);
      }
      await purgeDeleted(systemDb, store, parts.authProvider, clock.now());
      await cleanUpAppLinks(systemDb, store, clock.now());
    },
  });
  // SEC-079 (DEV-261): one e-mail a day to the platform owner, none on a day without news.
  recurring.push({
    name: 'daily_summary',
    run: async () => {
      const due = await claimDailySummary(systemDb, clock.now());
      if (!due) return;
      let done = false;
      try {
        const mail = dailySummaryMail(await dailySummaryFacts(systemDb, due), due.language);
        const link = portalUrl(`/${due.language}/admin`);
        const t = messagesFor(due.language).staffMails.dailySummary;
        const sent =
          mail &&
          (await codeMailer?.sendServiceMail({
            ...mail,
            to: due.recipient,
            language: due.language,
            ...(link ? { link: { label: t.open, url: link } } : {}),
            footer: t.footer,
            idempotencyKey: crypto.randomUUID(),
          }));
        done = !mail || (sent?.ok ?? false);
        if (!done) logger.warn({ event: 'staff.daily_summary_not_sent' });
      } finally {
        await endDailySummary(systemDb, due, done);
      }
    },
  });
  // EC-310: a smaller total made the parts of a team equal again; its owner hears it once.
  recurring.push({
    name: 'part_resets',
    run: async () =>
      forEachContext('part_resets', await partResets(systemDb), async ({ accountId }, { reset_at }) => {
        await notifications.notify({
          accountId,
          type: 'system_alert',
          template: 'partsEqualAgain',
          link: '/settings/members',
          dedupeKey: `parts-reset:${new Date(reset_at).toISOString()}`,
          forceChannels: ['email'],
        });
        await partResetTold(systemDb, accountId, reset_at);
      }),
  });
  Object.assign(
    handlers,
    createJobHandlers({
      auth,
      notifications,
      engine,
      chat,
      documents,
      kb,
      memory,
      retention,
      coordinator,
      meetings,
      reports,
      scheduler,
      channels,
      teams,
      dataRights,
      loginAlert,
    }),
  );
  return {
    env,
    db,
    globalDb,
    clock,
    jobs,
    notifications,
    usage,
    usageStats: new UsageService({ db, clock }),
    home: new HomeService({ db, clock }),
    retention,
    dataRights,
    activityLog: new ActivityLogService({ db }),
    coordinator,
    meetings,
    storage,
    speech,
    reports,
    scheduler,
    channels,
    apps,
    teams,
    teamsVerifier,
    hashSalt: env.IP_HASH_SALT ?? DEV_HASH_SALT,
    auth,
    signUp,
    accounts,
    deletion,
    members,
    staffAuth,
    staffTeam,
    staff,
    staffKnowledge,
    catalogue,
    catalogueTraining,
    agentTest,
    platformAi,
    notices,
    settings: new SettingsService({
      db,
      onTimeZoneChanged: async (accountId) => {
        await scheduler.recomputeNextRuns(accountId);
        await coordinator.rezoneReminders(accountId);
      },
    }),
    agents,
    gateway,
    engine,
    chat,
    documents,
    kb,
    memory,
    training: new TrainingService({ db, kb }),
    trash,
    web,
    retrieval,
    ai: new AiConnectionService({
      db,
      clock,
      keyring,
      auth,
      notices,
      fetch: parts.fetch,
      upstreamOrigin,
    }),
  };
}

function fromEnvironment(): Container {
  const env = serverEnv();
  if (!env.APP_KEK || !env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Server is not configured.' });
  }
  return buildContainer({
    env,
    db: getDb(),
    systemDb: getSystemDb(),
    globalDb: getGlobalDb(),
    staffDb: getStaffDb(),
    clock: systemClock,
    keyring: createKeyring(env.APP_KEK, env.APP_KEK_VERSION ?? 1),
    authProvider: new SupabaseAuthProvider({
      url: env.NEXT_PUBLIC_SUPABASE_URL,
      secretKey: env.SUPABASE_SECRET_KEY,
    }),
    fetch,
  });
}

let cached: Container | undefined;
let override: Container | undefined;

export function container(): Container {
  if (override) return override;
  cached ??= fromEnvironment();
  return cached;
}

/** Tests only. */
export function setContainerForTests(c: Container | undefined): void {
  override = c;
}
