import { randomToken, sha256Hex } from '@/lib/crypto/hash';
import type { GlobalDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { TERMS_VERSION } from '@/lib/legal';
import { logger } from '@/lib/logger';
import { consumeToken, enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import type { Clock } from '@/lib/time/clock';

import type { AuthProvider } from './auth-provider';
import type { BotCheck } from './bot-check';
import {
  EMAIL_CODE_MAX_ATTEMPTS,
  EMAIL_CODE_TTL_MS,
  maskEmail,
  newEmailCode,
  sameCodeHash,
  type SecurityCodeMailer,
} from './email-code';
import * as repo from './repo';
import type { SignUpInput } from './schemas';
import type { AuthService, NewSession } from './service';
import type { RequestMeta } from './types';

/** RULE-101: an unfinished sign-up is kept at most 24 hours. */
export const SIGN_UP_KEEP_MS = 24 * 3_600_000;
/** A request that is finishing a sign-up holds it this long; after that a crashed one can be repeated. */
export const SIGN_UP_CLAIM_MS = 2 * 60 * 1000;
export const DEFAULT_TIME_ZONE = 'Asia/Riyadh';

/** What the system step needs to create the login and its first account (`src/jobs/system/accounts.ts`). */
export interface FinishSignUp {
  pendingId: string;
  userId: string;
  meta: RequestMeta;
  now: Date;
}

export interface SignUpDeps {
  db: GlobalDb;
  clock: Clock;
  provider: AuthProvider;
  auth: AuthService;
  /** Missing (no keys configured): sign-up is closed. */
  botCheck?: BotCheck;
  codeMailer?: SecurityCodeMailer;
  runAfterResponse: (task: () => Promise<void>) => void;
  /** CR-020 C2b (RULE-108): refuses an invitation that ended or is for another address. */
  assertInvitation: (token: string, email: string) => Promise<void>;
  /**
   * One transaction on the system connection; removes the pending row. Returns the new account, the organization of the
   * invitation, or null when that invitation is no longer valid (the login then has no account yet).
   */
  finish: (input: FinishSignUp) => Promise<{ accountId: string | null }>;
}

export interface SignUpAccepted {
  signUpToken: string;
  codeSentTo: string;
}

/**
 * CR-020 C2 (US-103; ADR-039 §1, §3; RULE-101, RULE-090, EC-170, SEC-061): free sign-up with e-mail and password.
 *
 * The browser learns nothing about an address: every check that depends on it runs after the answer. The password goes
 * to Supabase Auth only; the pending row holds hashes. Until the code is entered nothing exists that can sign in.
 */
export class SignUpService {
  constructor(private readonly deps: SignUpDeps) {}

  /** Sign-up is open only while the bot check is configured (ADR-039 §1). */
  get open(): boolean {
    return this.deps.botCheck !== undefined;
  }

  /**
   * API-130, also "Send a new code" (the page sends the form again; the newest sign-up replaces the older one). The
   * per-address limits are the same for every address, known or not. Always the same `202` body.
   */
  async start(
    input: SignUpInput,
    meta: RequestMeta,
    limitHourly: () => Promise<void>,
  ): Promise<SignUpAccepted> {
    const { auth, botCheck, db, clock } = this.deps;
    if (!botCheck) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Sign-up is not open.' });
    const reasons = await auth.newPasswordReasons(input.password);
    if (reasons.length > 0) throw new AppError('PASSWORD_TOO_WEAK', { extensions: { reasons } });
    if (!(await botCheck.verify(input.botToken))) throw new AppError('BOT_CHECK_FAILED');
    await limitHourly();
    const email = input.email.toLowerCase();
    if (input.invitationToken) await this.deps.assertInvitation(input.invitationToken, email);
    const key = `sign-up:${auth.addressHash(email)}`;
    await enforceRateLimit(db, `${key}:resend`, RATE_LIMITS.signUpResend, clock);
    await enforceRateLimit(db, `${key}:hour`, RATE_LIMITS.signUpAddress, clock);

    const token = randomToken();
    this.deps.runAfterResponse(async () => {
      try {
        await this.prepare(email, input, token, key, meta);
      } catch (error) {
        logger.error({ event: 'auth.sign_up_failed', errorType: (error as Error).name });
      }
    });
    return { signUpToken: token, codeSentTo: maskEmail(email) };
  }

  /** After the answer: the notice to an existing login, or a new unfinished sign-up and its code. */
  private async prepare(
    email: string,
    input: SignUpInput,
    token: string,
    key: string,
    meta: RequestMeta,
  ): Promise<void> {
    const { db, provider, codeMailer, auth, clock } = this.deps;
    const known = await repo.signUpAddress(db, email);
    if (known.loginUserId) {
      const { allowed } = await consumeToken(db, `${key}:notice`, RATE_LIMITS.signUpNotice, clock);
      if (!allowed) return;
      const sent = await codeMailer?.sendSignUpNotice({
        to: email,
        language: input.uiLanguage,
        idempotencyKey: sha256Hex(token).slice(0, 32),
      });
      if (!sent?.ok) logger.warn({ event: 'auth.sign_up_notice_not_sent' });
      return;
    }
    // SEC-061: the newest sign-up wins, so nobody can reserve an address with a password of their own. W-C2b: a
    // sign-up that is being finished at this moment is left alone.
    if (!(await repo.dropPendingSignUp(db, email, clock.now(), SIGN_UP_CLAIM_MS))) return;
    if (known.unfinishedUserId) await provider.deleteUser(known.unfinishedUserId);

    const created = await provider.createUnconfirmedUser(email, input.password);
    if (!created) return;
    const now = clock.now();
    const code = newEmailCode();
    const codeExpiresAt = new Date(now.getTime() + EMAIL_CODE_TTL_MS);
    let pendingId: string;
    try {
      pendingId = await repo.insertPendingSignUp(db, {
        emailNorm: email,
        authUserId: created.userId,
        tokenHash: sha256Hex(token),
        accountType: input.accountType ?? null,
        invitationTokenHash: input.invitationToken ? sha256Hex(input.invitationToken) : null,
        organizationName: input.organizationName ?? null,
        uiLanguage: input.uiLanguage,
        timeZone: input.timeZone ?? DEFAULT_TIME_ZONE,
        termsVersion: TERMS_VERSION,
        codeHash: auth.hashCode('sign_up', code),
        codeExpiresAt,
        ipHash: meta.ipHash,
        now,
        expiresAt: new Date(now.getTime() + SIGN_UP_KEEP_MS),
      });
    } catch (error) {
      await provider.deleteUser(created.userId);
      throw error;
    }
    const sent = await codeMailer
      ?.sendSecurityCode({
        to: email,
        language: input.uiLanguage,
        timeZone: input.timeZone ?? DEFAULT_TIME_ZONE,
        purpose: 'sign_up',
        code,
        expiresAt: codeExpiresAt,
        idempotencyKey: pendingId,
      })
      .catch(() => ({ ok: false as const }));
    // The page offers "Send a new code"; the row stays so that the clean-up removes it with its user.
    if (!sent?.ok) logger.warn({ event: 'auth.sign_up_code_not_sent' });
  }

  /**
   * API-131: a wrong, expired, used or decoy token or code is the same `401`. A right code confirms the address at
   * Supabase, creates the login and the account in one transaction (state `read_only`, RULE-120) and signs in. If a
   * step fails the sign-up is freed and the same code can be sent again.
   */
  async verify(token: string, code: string, meta: RequestMeta): Promise<NewSession> {
    const { db, provider, auth, clock } = this.deps;
    const typed = auth.hashCode('sign_up', code);
    const pending = await repo.claimSignUpCodeEntry(
      db,
      sha256Hex(token),
      clock.now(),
      EMAIL_CODE_MAX_ATTEMPTS,
    );
    // The comparison also runs for a decoy token, so both answers take the same steps.
    const matches = sameCodeHash(pending?.code_hash ?? '0'.repeat(64), typed);
    if (!pending || !matches) throw new AppError('MFA_CODE_INVALID');
    if (!(await repo.claimPendingSignUp(db, pending.id, clock.now(), SIGN_UP_CLAIM_MS)))
      throw new AppError('MFA_CODE_INVALID');
    try {
      await provider.confirmEmail(pending.auth_user_id);
      await this.deps.finish({
        pendingId: pending.id,
        userId: pending.auth_user_id,
        meta,
        now: clock.now(),
      });
    } catch (error) {
      await repo.releasePendingSignUp(db, pending.id);
      logger.error({ event: 'auth.sign_up_not_finished', errorType: (error as Error).name });
      throw new AppError('SERVICE_UNAVAILABLE', { cause: error });
    }
    return auth.openFirstSession(pending.auth_user_id, meta);
  }
}
