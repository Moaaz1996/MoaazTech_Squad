import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { messagesFor } from '@/lib/i18n/messages';
import { logger } from '@/lib/logger';
import type { Clock } from '@/lib/time/clock';
import { formatDateTime } from '@/lib/time/zones';
import type {
  ActivityEvent,
  ActivityMetadata,
  AuthService,
  LoginUser,
  RequestMeta,
  SecurityCodeMailer,
  SessionUser,
} from '@/modules/auth';

import * as repo from './repo';

/**
 * CR-020 C7 (US-115; ADR-032 §5, §7; RULE-121, RULE-122): deleting an account or a login, and 30 days to undo it. The
 * database decides who may do it and ends sessions, links and waiting work in one transaction; the clean-up after the 30
 * days is a platform step (`src/jobs/system/deletion.ts`).
 */
export interface DeletionDeps {
  /** Tenant connection. */
  db: Db;
  /** Login connection. */
  globalDb: Db;
  clock: Clock;
  auth: Pick<AuthService, 'loginActivity' | 'preferences'>;
  mailer?: Pick<SecurityCodeMailer, 'sendServiceMail'>;
  appUrl: string;
  activity: (
    tx: Db,
    accountId: string,
    event: ActivityEvent,
    meta: RequestMeta,
    metadata: ActivityMetadata,
  ) => Promise<void>;
  /** Runs the e-mails after the answer. */
  after: (work: () => Promise<void>) => void;
}

/** RULE-121: what the person types; for an organization its name. */
export const DELETE_ACCOUNT_PHRASES = ['DELETE MY ACCOUNT', 'احذف حسابي'] as const;
/** RULE-122. */
export const DELETE_LOGIN_PHRASES = ['DELETE MY LOGIN', 'احذف تسجيل دخولي'] as const;

const tidy = (text: string) => text.normalize('NFC').trim().replace(/\s+/g, ' ');
function assertPhrase(typed: string, allowed: readonly string[]): void {
  if (!allowed.some((phrase) => tidy(phrase) === tidy(typed)))
    throw new AppError('DELETE_CONFIRMATION_MISMATCH');
}

export type DeletionMail =
  'accountDeleted' | 'organizationDeleted' | 'memberLost' | 'loginDeleted' | 'reminder';

export interface DeletionMailInput {
  kind: DeletionMail;
  to: string;
  userId: string;
  /** Null for a personal account and a login. */
  organization: string | null;
  until: Date;
  key: string;
}

/** One e-mail about a deletion, in the language and time zone of the person who gets it (EC-216). */
export async function sendDeletionMail(
  deps: Pick<DeletionDeps, 'auth' | 'mailer' | 'appUrl'>,
  { kind, to, userId, organization, until, key }: DeletionMailInput,
): Promise<boolean> {
  const { language, timeZone } = await deps.auth.preferences(userId);
  const t = messagesFor(language);
  const mails = t.deletionMails;
  const text =
    kind === 'reminder' ? mails[organization ? 'reminderOrganization' : 'reminderAccount'] : mails[kind];
  const fill = (value: string) =>
    value
      .replace('{organization}', () => organization ?? '')
      .replace('{date}', () => formatDateTime(until, language, timeZone));
  const sent = await deps.mailer?.sendServiceMail({
    to,
    language,
    subject: fill(text.subject),
    paragraphs: [fill(text.body), fill(text.more)],
    ...(kind === 'memberLost'
      ? {}
      : { link: { label: mails.open, url: `${deps.appUrl}/${language}/sign-in` } }),
    footer: t.memberMails.footer,
    idempotencyKey: key,
  });
  if (!sent?.ok) logger.warn({ event: 'accounts.deletion_mail_not_sent', kind });
  return sent?.ok ?? false;
}

export class DeletionService {
  constructor(private readonly deps: DeletionDeps) {}

  /** API-165: `deleted` when the account was never activated and holds nothing (EC-174). */
  async deleteAccount(
    user: SessionUser,
    phrase: string,
    meta: RequestMeta,
  ): Promise<{ state: 'deleting' | 'deleted'; deleteAfter: string | null }> {
    const now = this.deps.clock.now();
    const { until, name, people } = await this.deps.db.transaction(async (tx) => {
      const account = await repo.findAccount(tx, user.accountId);
      if (!account) throw new AppError('MEMBERSHIP_ENDED');
      const organization = account.type === 'organization' ? account.name : null;
      assertPhrase(phrase, organization === null ? DELETE_ACCOUNT_PHRASES : [organization]);
      const before = await repo.activePeople(tx);
      // Written first: afterwards nobody can write in this account.
      await this.deps.activity(tx, user.accountId, 'account_deleted', meta, {});
      return { until: await repo.deleteAccount(tx, user.sessionId, now), name: organization, people: before };
    });
    if (!until) return { state: 'deleted', deleteAfter: null };
    this.deps.after(async () => {
      for (const { user_id: userId, email, role } of people) {
        const owner = name === null ? 'accountDeleted' : 'organizationDeleted';
        await this.mail({
          kind: role === 'owner' ? owner : 'memberLost',
          to: email,
          userId,
          organization: name,
          until,
          key: `account-deleted-${user.accountId}-${userId}-${now.getTime()}`,
        });
      }
    });
    return { state: 'deleting', deleteAfter: until.toISOString() };
  }

  /** API-166. */
  async restoreAccount(user: SessionUser, meta: RequestMeta): Promise<void> {
    await this.deps.db.transaction(async (tx) => {
      await repo.restoreAccount(tx, this.deps.clock.now());
      await this.deps.activity(tx, user.accountId, 'account_restored', meta, {});
    });
  }

  /** API-144: every session ends, also this one. */
  async deleteLogin(
    user: LoginUser,
    phrase: string,
    meta: RequestMeta,
  ): Promise<{ state: 'deleting'; deleteAfter: string }> {
    assertPhrase(phrase, DELETE_LOGIN_PHRASES);
    const now = this.deps.clock.now();
    const until = await this.deps.globalDb.transaction(async (tx) => {
      const end = await repo.deleteLogin(tx, user.userId, now);
      await this.deps.auth.loginActivity(tx, user.userId, 'login_deleted', meta);
      return end;
    });
    this.deps.after(() =>
      this.mail({
        kind: 'loginDeleted',
        to: user.email,
        userId: user.userId,
        organization: null,
        until,
        key: `login-deleted-${user.userId}-${now.getTime()}`,
      }),
    );
    return { state: 'deleting', deleteAfter: until.toISOString() };
  }

  /** API-145. */
  async restoreLogin(user: LoginUser, meta: RequestMeta): Promise<void> {
    await this.deps.globalDb.transaction(async (tx) => {
      await repo.restoreLogin(tx, user.userId, this.deps.clock.now());
      await this.deps.auth.loginActivity(tx, user.userId, 'login_restored', meta);
    });
  }

  private async mail(input: DeletionMailInput): Promise<void> {
    try {
      await sendDeletionMail(this.deps, input);
    } catch (error) {
      logger.error({ event: 'accounts.deletion_mail_failed', errorType: (error as Error).name });
    }
  }
}
