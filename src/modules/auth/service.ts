import { createHmac } from 'node:crypto';

import { openBlob, sealToBlob, type Keyring } from '@/lib/crypto/envelope';
import { randomToken, saltedHash, sha256Hex } from '@/lib/crypto/hash';
import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { Clock } from '@/lib/time/clock';

import { verifiedTotp, verifiedTotpFactors, type AuthFactor, type AuthProvider } from './auth-provider';
import {
  EMAIL_CODE_HOURLY_MAX,
  EMAIL_CODE_RESEND_MS,
  EMAIL_CODE_TTL_MS,
  EMAIL_CODE_WINDOW_MS,
  SIGN_IN_STEP_MS,
  hashEmailCode,
  maskEmail,
  newEmailCode,
  sameCodeHash,
  type EmailCodePurpose,
  type SecurityCodeMailer,
} from './email-code';
import * as repo from './repo';
import type { ActivityEvent, ActivityMetadata, RequestMeta, SessionUser } from './types';

/** RULE-066 */
export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
/** CR-017 RULE-090: the sign-in step is open 10 minutes after the last code (at most 30 after the password). */
export const CHALLENGE_TTL_MS = SIGN_IN_STEP_MS;
/** CR-017 (API-118): the authenticator set-up must be confirmed within 10 minutes. */
export const AUTHENTICATOR_SETUP_TTL_MS = 10 * 60 * 1000;
/** CR-017 EC-143: the 5th wrong first app code cancels the set-up. */
export const AUTHENTICATOR_SETUP_MAX_ATTEMPTS = 5;
/** API-007: re-authentication is valid 5 minutes. */
export const REAUTH_TTL_MS = 5 * 60 * 1000;
/** Avoid a write on every request: last activity is refreshed at most every 30 s. */
const TOUCH_INTERVAL_MS = 30 * 1000;
/** Stored instead of a provider session when the challenge never needs one (authenticator app off). */
const NO_PROVIDER_SESSION = '';

/**
 * RULE-094 (ADR-004 amendment CR-017 §6d (4)): metadata of the sign-in events comes from this allow-list only, so
 * nothing taken from a request (a code, a token, an address) can reach the activity log. Other events keep their
 * own documented metadata.
 */
const AUTH_ACTIVITY_METADATA: Partial<Record<ActivityEvent, readonly string[]>> = {
  sign_in: ['method'],
  sign_in_failed: [],
  lockout: ['durationMinutes'],
  mfa_enrolled: [],
  mfa_disabled: ['reason'],
  sign_out: [],
};

export type SignInMethod = 'email' | 'totp';

export type SecurityAlertTemplate =
  | 'authenticatorRemovedOutside'
  | 'authenticatorRepaired'
  | 'providerAuthEmailRefused'
  | 'passwordChangedOutside'
  | 'providerAccountChanged';

/** API-123: the hook's answer. `refused` = Supabase sends nothing and returns an error to whoever called it. */
export type ProviderEmailOutcome = 'accepted' | 'refused';

export interface AuthDeps {
  db: Db;
  provider: AuthProvider;
  keyring: Keyring;
  clock: Clock;
  /** Salt for IP and e-mail hashes (IP_HASH_SALT). */
  hashSalt: string;
  /** RULE-065, default 60. */
  idleMinutes: number;
  /**
   * RULE-065 (CR-007 D-1, TD-057, SEC-005): a session ends this many hours after sign-in whatever the activity
   * (default 12); the owner signs in again with password and code. Answered `401 UNAUTHENTICATED`.
   */
  maxSessionHours?: number;
  /**
   * CR-017 (RULE-090, ADR-011 amendment): sends the e-mailed codes at once. Missing (no mail provider configured)
   * means every code fails with `503 EMAIL_CODE_NOT_SENT`: there is never a fallback to the password alone.
   */
  codeMailer?: SecurityCodeMailer;
  /**
   * CR-017 security alerts that are NOT the owner's switch (Q-12: the switch sends none): an authenticator
   * factor found at the identity provider while the app is off (EC-118, a bypass sign), a setting "on" without
   * a factor (EC-119), and what the Supabase Send Email Hook reports (API-123). In-app always; `email: true` also
   * forces the e-mail (retried job). Called inside the change's transaction where there is one.
   */
  notifySecurityAlert?: (
    input: {
      accountId: string;
      userId: string;
      template: SecurityAlertTemplate;
      dedupeKey: string;
      email: boolean;
    },
    tx?: Db,
  ) => Promise<void>;
}

/** API-002 (CR-017): always a challenge; the password alone never creates a session (RULE-089). */
export interface SignInChallenge {
  challengeToken: string;
  /** Kept for the contract; always false (no forced enrolment at sign-in, CR-017 Q-8). */
  mfaEnrollmentRequired: false;
  expiresAt: string;
  methods: SignInMethod[];
  emailCodeSent: boolean;
  emailHint: string;
  codeExpiresAt?: string;
  resendAvailableAt?: string;
}

/** API-120 / API-121 `EmailCodeSent`: the code itself is never returned (RULE-094). */
export interface EmailCodeSent {
  sentTo: string;
  expiresAt: string;
  resendAvailableAt: string;
}

export interface NewSession {
  token: string;
  user: SessionUser;
}

export class AuthService {
  private codeKeyCache: Buffer | undefined;

  constructor(private readonly deps: AuthDeps) {}

  /** Key of the e-mailed-code HMAC, derived from the current key encryption key (no new secret, P). */
  private get codeKey(): Buffer {
    if (!this.codeKeyCache) {
      const kek = this.deps.keyring.keyFor(this.deps.keyring.currentVersion);
      if (!kek) throw new Error('keyring has no current key');
      this.codeKeyCache = createHmac('sha256', kek).update('msq-auth-email-code-v1').digest();
    }
    return this.codeKeyCache;
  }

  private emailHash(email: string): string {
    return saltedHash(this.deps.hashSalt, 'email', email.trim().toLowerCase());
  }

  /** Salted hash of a client IP (raw IPs are never stored). */
  ipHash(ip: string): string {
    return saltedHash(this.deps.hashSalt, 'ip', ip);
  }

  // --- RULE-066 -----------------------------------------------------------------------------------------

  private async assertNotLocked(emailHash: string): Promise<void> {
    const until = await repo.lockedUntil(this.deps.db, emailHash);
    const now = this.deps.clock.now();
    if (until && until > now) {
      throw new AppError('AUTH_LOCKED', {
        retryAfterSeconds: Math.ceil((until.getTime() - now.getTime()) / 1000),
      });
    }
  }

  /** Records a failed attempt (password or code) and locks after the 5th in 15 minutes. */
  private async recordFailure(
    emailHash: string,
    meta: RequestMeta,
    user: repo.UserRow | undefined,
  ): Promise<void> {
    const { db, clock } = this.deps;
    const now = clock.now();
    await db.transaction(async (tx) => {
      await repo.insertLoginAttempt(tx, { emailHash, ipHash: meta.ipHash, succeeded: false, at: now });
      if (user) await this.activity(tx, user.account_id, 'sign_in_failed', meta, {});
      const failures = await repo.countRecentFailures(
        tx,
        emailHash,
        new Date(now.getTime() - LOCKOUT_WINDOW_MS),
      );
      if (failures >= LOCKOUT_THRESHOLD) {
        const until = new Date(now.getTime() + LOCKOUT_DURATION_MS);
        await repo.setLockout(tx, emailHash, until);
        if (user) {
          await this.activity(tx, user.account_id, 'lockout', meta, { durationMinutes: 15 });
          await repo.enqueueLockoutEmail(tx, user, until, now);
        }
      }
    });
  }

  /**
   * Only a complete sign-in or re-authentication (password AND code) is a success. A correct password alone is
   * never recorded as one: it would reset the failure count and allow unlimited code guesses (RULE-066).
   */
  private async recordSuccess(emailHash: string, meta: RequestMeta): Promise<void> {
    await repo.insertLoginAttempt(this.deps.db, {
      emailHash,
      ipHash: meta.ipHash,
      succeeded: true,
      at: this.deps.clock.now(),
    });
  }

  // --- E-mailed codes (RULE-090, RULE-094) --------------------------------------------------------------

  /**
   * Makes, stores (keyed hash only) and e-mails one code. The code exists only inside this function and the mail
   * adapter call; nothing returned, logged or stored holds it (RULE-094). Limits (RULE-090): one code per person
   * and purpose every 60 seconds, at most 5 per person in any 60 minutes (all purposes), checked and written
   * under a per-person lock. A newer code ends the older open code of the same purpose and binding. If the e-mail
   * cannot be sent the row is deleted (no usable code) and `503 EMAIL_CODE_NOT_SENT` is thrown (EC-110).
   */
  private async issueEmailCode(
    user: { id: string; account_id: string; email: string },
    purpose: EmailCodePurpose,
    binding: repo.EmailCodeBinding,
  ): Promise<EmailCodeSent> {
    const { db, clock, codeMailer } = this.deps;
    const now = clock.now();
    const expiresAt = new Date(now.getTime() + EMAIL_CODE_TTL_MS);
    const code = newEmailCode();
    const codeId = await db.transaction(async (tx) => {
      await repo.lockEmailCodes(tx, user.id);
      const last = await repo.lastEmailCodeAt(tx, user.id, purpose);
      if (last && now.getTime() - last.getTime() < EMAIL_CODE_RESEND_MS) {
        throw new AppError('RATE_LIMITED', {
          retryAfterSeconds: Math.ceil((last.getTime() + EMAIL_CODE_RESEND_MS - now.getTime()) / 1000),
          rule: 'RULE-090',
        });
      }
      const recent = await repo.emailCodeTimesSince(
        tx,
        user.id,
        new Date(now.getTime() - EMAIL_CODE_WINDOW_MS),
      );
      if (recent.length >= EMAIL_CODE_HOURLY_MAX) {
        const oldest = recent[recent.length - EMAIL_CODE_HOURLY_MAX] ?? now;
        throw new AppError('RATE_LIMITED', {
          retryAfterSeconds: Math.max(
            1,
            Math.ceil((oldest.getTime() + EMAIL_CODE_WINDOW_MS - now.getTime()) / 1000),
          ),
          rule: 'RULE-090',
        });
      }
      await repo.supersedeOpenEmailCodes(tx, purpose, binding, now);
      return repo.insertEmailCode(tx, {
        accountId: user.account_id,
        userId: user.id,
        purpose,
        binding,
        codeHash: hashEmailCode(this.codeKey, purpose, code),
        now,
        expiresAt,
      });
    });
    const context = await repo.mailContext(db, user.account_id);
    let result: Awaited<ReturnType<SecurityCodeMailer['sendSecurityCode']>> = { ok: false };
    if (codeMailer) {
      try {
        result = await codeMailer.sendSecurityCode({
          to: user.email,
          language: context.language,
          timeZone: context.timeZone,
          purpose,
          code,
          expiresAt,
          idempotencyKey: codeId,
        });
      } catch {
        result = { ok: false }; // the adapter's error is never passed on (it could hold the request)
      }
    }
    if (!result.ok) {
      await repo.deleteEmailCode(db, codeId);
      throw new AppError('EMAIL_CODE_NOT_SENT');
    }
    await repo.setEmailCodeDelivery(db, codeId, result.providerId ?? null);
    return {
      sentTo: maskEmail(user.email),
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: new Date(now.getTime() + EMAIL_CODE_RESEND_MS).toISOString(),
    };
  }

  /**
   * Checks a typed code against the newest usable code of this purpose and binding (constant-time comparison of
   * the keyed hashes). Every entry is claimed on the code first (at most 5, SEC-027); a wrong 5th entry ends it;
   * the caller counts a wrong entry towards RULE-066.
   * Returns the code row to use in the success transaction, or undefined.
   */
  private async matchEmailCode(
    userId: string,
    purpose: EmailCodePurpose,
    binding: repo.EmailCodeBinding,
    typed: string,
  ): Promise<repo.ActiveEmailCode | undefined> {
    const { db, clock } = this.deps;
    // SEC-027: the entry is counted atomically BEFORE the comparison, so parallel requests cannot compare more
    // than 5 entries with one code (RULE-090).
    const active = await repo.claimEmailCodeEntry(db, userId, purpose, binding, clock.now());
    if (!active) return undefined;
    if (sameCodeHash(active.code_hash, hashEmailCode(this.codeKey, purpose, typed))) return active;
    await repo.endEmailCodeIfExhausted(db, active.id, clock.now());
    return undefined;
  }

  // --- EC-118 / EC-119: provider factors kept in step with the setting (SEC-020 idea, CR-017) -------------

  /**
   * At each sign-in (after a correct password) the setting is compared with the verified factors Supabase
   * returned. App off but a verified factor present: it was enrolled directly at the provider (a bypass sign), so
   * it is removed with the admin key, `mfa_disabled` (`reason: provider_factor_removed`) and a security alert.
   * App on but no verified factor: the setting is repaired to off, `mfa_disabled` (`reason: no_provider_factor`)
   * and an alert. Returns whether the app is on after the check. Unverified factors are left alone (an
   * authenticator set-up may be in progress in another session).
   */
  private async repairFactors(
    user: repo.UserRow,
    factors: AuthFactor[],
    meta: RequestMeta,
  ): Promise<boolean> {
    const { db, provider } = this.deps;
    const verified = verifiedTotpFactors(factors);
    if (!user.totp_enabled && verified.length > 0) {
      for (const factor of verified) await provider.deleteFactorAsAdmin(user.id, factor.id);
      await db.transaction(async (tx) => {
        await this.activity(tx, user.account_id, 'mfa_disabled', meta, { reason: 'provider_factor_removed' });
        await this.deps.notifySecurityAlert?.(
          {
            accountId: user.account_id,
            userId: user.id,
            template: 'authenticatorRemovedOutside',
            dedupeKey: `authenticator_removed_outside:${randomToken()}`,
            email: true,
          },
          tx,
        );
      });
      return false;
    }
    if (user.totp_enabled && verified.length === 0) {
      await db.transaction(async (tx) => {
        if (!(await repo.setTotpEnabled(tx, user.id, false))) return;
        await this.activity(tx, user.account_id, 'mfa_disabled', meta, { reason: 'no_provider_factor' });
        await this.deps.notifySecurityAlert?.(
          {
            accountId: user.account_id,
            userId: user.id,
            template: 'authenticatorRepaired',
            dedupeKey: `authenticator_repaired:${randomToken()}`,
            email: true,
          },
          tx,
        );
      });
      return false;
    }
    return user.totp_enabled;
  }

  // --- API-002 ------------------------------------------------------------------------------------------

  /**
   * Password step (RULE-089). Lockout first; unknown e-mail and wrong password give the same answer. Never a
   * session. App off (default): the sign-in code is e-mailed at once (`methods: [email]`); if it cannot be sent
   * or a limit applies, `emailCodeSent` is false and the browser offers API-120. App on: nothing is e-mailed yet
   * (`methods: [totp, email]`, the owner chooses). The provider session is kept (encrypted) only while the app is
   * on, for the TOTP check of API-003; otherwise it is signed out at once.
   */
  async signIn(email: string, password: string, meta: RequestMeta): Promise<SignInChallenge> {
    const { db, provider, keyring, clock } = this.deps;
    const emailHash = this.emailHash(email);
    await this.assertNotLocked(emailHash);

    const user = await repo.findUserByEmail(db, email.trim());
    const result = await provider.signInWithPassword(email.trim(), password);
    if (!result.ok || !user || result.userId !== user.id) {
      await this.recordFailure(emailHash, meta, user);
      throw new AppError('INVALID_CREDENTIALS');
    }

    let appOn: boolean;
    try {
      appOn = await this.repairFactors(user, result.factors, meta);
    } catch (error) {
      await provider.signOut(result.accessToken);
      throw error;
    }
    if (!appOn) await provider.signOut(result.accessToken);

    const now = clock.now();
    const token = randomToken();
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);
    const challengeId = await repo.insertChallenge(db, {
      tokenHash: sha256Hex(token),
      accountId: user.account_id,
      userId: user.id,
      providerSession: sealToBlob(
        keyring,
        appOn ? result.accessToken : NO_PROVIDER_SESSION,
        `challenge:${user.id}`,
      ),
      expiresAt,
      now,
    });
    const answer: SignInChallenge = {
      challengeToken: token,
      mfaEnrollmentRequired: false,
      expiresAt: expiresAt.toISOString(),
      methods: appOn ? ['totp', 'email'] : ['email'],
      emailCodeSent: false,
      emailHint: maskEmail(user.email),
    };
    if (appOn) return answer;
    try {
      const sent = await this.issueEmailCode(user, 'sign_in', { challengeId });
      return {
        ...answer,
        emailCodeSent: true,
        codeExpiresAt: sent.expiresAt,
        resendAvailableAt: sent.resendAvailableAt,
      };
    } catch (error) {
      if (error instanceof AppError && error.code === 'RATE_LIMITED') {
        const at = new Date(now.getTime() + (error.retryAfterSeconds ?? 60) * 1000);
        return { ...answer, resendAvailableAt: at.toISOString() };
      }
      if (error instanceof AppError && error.code === 'EMAIL_CODE_NOT_SENT') return answer;
      throw error;
    }
  }

  private async openSignInChallenge(token: string, invalid: 'UNAUTHENTICATED' | 'MFA_CODE_INVALID') {
    const { db, keyring, clock } = this.deps;
    const challenge = await repo.findOpenChallenge(db, sha256Hex(token), clock.now(), { purpose: 'sign_in' });
    if (!challenge) throw new AppError(invalid);
    const user = await repo.findUserById(db, challenge.user_id);
    if (!user) throw new AppError(invalid);
    const accessToken = openBlob(keyring, challenge.provider_session, `challenge:${user.id}`).toString(
      'utf8',
    );
    return { challenge, user, accessToken };
  }

  // --- API-120 ------------------------------------------------------------------------------------------

  /**
   * Sends (or resends) the sign-in code for an open challenge: after "E-mail me a code" (app on) or "Send a new
   * code". Locked: `423`, no code. Limits: `429` (not a failure). The step stays open 10 minutes after this code,
   * at most 30 minutes after the password.
   */
  async sendSignInEmailCode(challengeToken: string): Promise<EmailCodeSent> {
    const { challenge, user } = await this.openSignInChallenge(challengeToken, 'UNAUTHENTICATED');
    await this.assertNotLocked(this.emailHash(user.email));
    const sent = await this.issueEmailCode(user, 'sign_in', { challengeId: challenge.id });
    await repo.extendChallenge(this.deps.db, challenge.id, new Date(sent.expiresAt));
    return sent;
  }

  // --- API-003 ------------------------------------------------------------------------------------------

  /**
   * Code step: `email` checks the newest usable sign-in code of this challenge; `totp` only while the app is on,
   * with the provider session of the password step. Wrong codes count towards RULE-066 (and 5 wrong entries end
   * an e-mailed code). `totp` while the app is off is refused without counting (no code was checked). The code,
   * the challenge and the session are written in one transaction, so a code or a challenge works once.
   */
  async verifySignIn(
    challengeToken: string,
    method: SignInMethod,
    code: string,
    meta: RequestMeta,
  ): Promise<NewSession> {
    const { db, provider, clock } = this.deps;
    const { challenge, user, accessToken } = await this.openSignInChallenge(
      challengeToken,
      'MFA_CODE_INVALID',
    );
    const emailHash = this.emailHash(user.email);
    await this.assertNotLocked(emailHash);

    let emailCode: repo.ActiveEmailCode | undefined;
    let ok = false;
    if (method === 'totp') {
      if (!user.totp_enabled || accessToken === NO_PROVIDER_SESSION) throw new AppError('MFA_CODE_INVALID');
      const factor = verifiedTotp(await provider.listFactors(accessToken));
      ok = factor !== undefined && (await provider.verifyTotp(accessToken, factor.id, code));
    } else {
      emailCode = await this.matchEmailCode(user.id, 'sign_in', { challengeId: challenge.id }, code);
      ok = emailCode !== undefined;
    }
    if (!ok) {
      await this.recordFailure(emailHash, meta, user);
      throw new AppError('MFA_CODE_INVALID');
    }

    const session = await db.transaction(async (tx) => {
      const now = clock.now();
      if (!(await repo.useChallenge(tx, challenge.id, now))) throw new AppError('MFA_CODE_INVALID');
      if (emailCode && !(await repo.useEmailCode(tx, emailCode.id, now)))
        throw new AppError('MFA_CODE_INVALID');
      await repo.supersedeOpenEmailCodes(tx, 'sign_in', { challengeId: challenge.id }, now);
      return this.createSession(tx, user, meta, { method: method === 'totp' ? 'totp' : 'email_code' });
    });
    await this.recordSuccess(emailHash, meta);
    if (accessToken !== NO_PROVIDER_SESSION) await provider.signOut(accessToken);
    return session;
  }

  private async createSession(
    tx: Db,
    user: repo.UserRow,
    meta: RequestMeta,
    activityMeta: ActivityMetadata,
  ): Promise<NewSession> {
    const token = randomToken();
    const sessionId = await repo.insertSession(tx, {
      accountId: user.account_id,
      userId: user.id,
      tokenHash: sha256Hex(token),
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
      now: this.deps.clock.now(),
    });
    await this.activity(tx, user.account_id, 'sign_in', meta, activityMeta);
    return {
      token,
      user: { sessionId, userId: user.id, accountId: user.account_id, email: user.email, role: user.role },
    };
  }

  // --- Every authenticated request (RULE-065: 60-minute idle and 12-hour maximum) ---------------------

  async authenticate(token: string | undefined): Promise<SessionUser> {
    if (!token) throw new AppError('UNAUTHENTICATED');
    const { db, clock, idleMinutes, maxSessionHours = 12 } = this.deps;
    const row = await repo.findLiveSession(db, sha256Hex(token));
    if (!row) throw new AppError('UNAUTHENTICATED');
    const now = clock.now();
    if (now.getTime() - new Date(row.created_at).getTime() >= maxSessionHours * 3_600_000) {
      await repo.revokeSession(db, row.session_id, now);
      throw new AppError('UNAUTHENTICATED');
    }
    const idleMs = now.getTime() - new Date(row.last_activity_at).getTime();
    if (idleMs >= idleMinutes * 60 * 1000) {
      await repo.revokeSession(db, row.session_id, now);
      throw new AppError('SESSION_IDLE_TIMEOUT');
    }
    if (idleMs >= TOUCH_INTERVAL_MS) await repo.touchSession(db, row.session_id, now);
    return {
      sessionId: row.session_id,
      userId: row.id,
      accountId: row.account_id,
      email: row.email,
      role: row.role,
    };
  }

  // --- CR-012 API-008 / API-113 (FR-102, RULE-081) ---------------------------------------------------------

  /** The owner's display name for the app's own screens only (D-2: never for AI providers, Telegram or e-mails). */
  async displayName(userId: string): Promise<string | null> {
    return repo.findDisplayName(this.deps.db, userId);
  }

  /** API-113: stores the normalised name (null clears it) and logs the field name only (NFR-008). */
  async setDisplayName(user: SessionUser, displayName: string | null, meta: RequestMeta): Promise<void> {
    await this.deps.db.transaction(async (tx) => {
      await repo.updateDisplayName(tx, user.userId, displayName);
      await this.activity(tx, user.accountId, 'settings_changed', meta, { fields: 'displayName' });
    });
  }

  // --- API-006 ------------------------------------------------------------------------------------------

  async signOut(user: SessionUser, meta: RequestMeta): Promise<void> {
    await this.deps.db.transaction(async (tx) => {
      await repo.revokeSession(tx, user.sessionId, this.deps.clock.now());
      await this.activity(tx, user.accountId, 'sign_out', meta, {});
    });
  }

  // --- API-121 ------------------------------------------------------------------------------------------

  /**
   * A code by e-mail for a signed-in step. `reauthenticate` (API-007): bound to this session. `change_password`
   * needs an open change attempt of API-122, which slice B3 builds; until then none exists (`409 CONFLICT`).
   * Locked: `423`; limits: `429`; e-mail down: `503 EMAIL_CODE_NOT_SENT`.
   */
  async sendEmailCode(
    user: SessionUser,
    purpose: 'reauthenticate' | 'change_password',
  ): Promise<EmailCodeSent> {
    if (purpose === 'change_password') throw new AppError('CONFLICT');
    await this.assertNotLocked(this.emailHash(user.email));
    return this.issueEmailCode(
      { id: user.userId, account_id: user.accountId, email: user.email },
      'reauthenticate',
      { sessionId: user.sessionId },
    );
  }

  // --- API-007 ------------------------------------------------------------------------------------------

  /**
   * Password AND a code, always (RULE-089): `email` = the newest `reauthenticate` code e-mailed to this session
   * (API-121); `totp` = the app code, only while the app is on (otherwise refused without counting). A wrong
   * password or code counts towards RULE-066. The code and the grant are written in one transaction.
   */
  async reauthenticate(
    user: SessionUser,
    password: string,
    method: SignInMethod,
    code: string,
    meta: RequestMeta,
  ): Promise<{ reauthToken: string; expiresAt: string }> {
    const { db, provider, clock } = this.deps;
    const row = await repo.findUserById(db, user.userId);
    if (!row) throw new AppError('UNAUTHENTICATED');
    const emailHash = this.emailHash(user.email);
    await this.assertNotLocked(emailHash);

    const result = await provider.signInWithPassword(user.email, password);
    if (!result.ok || result.userId !== user.userId) {
      await this.recordFailure(emailHash, meta, row);
      throw new AppError('INVALID_CREDENTIALS');
    }
    let emailCode: repo.ActiveEmailCode | undefined;
    try {
      let ok = false;
      if (method === 'totp') {
        if (!row.totp_enabled) throw new AppError('MFA_CODE_INVALID');
        const factor = verifiedTotp(result.factors);
        ok = factor !== undefined && (await provider.verifyTotp(result.accessToken, factor.id, code));
      } else {
        emailCode = await this.matchEmailCode(
          user.userId,
          'reauthenticate',
          { sessionId: user.sessionId },
          code,
        );
        ok = emailCode !== undefined;
      }
      if (!ok) {
        await this.recordFailure(emailHash, meta, row);
        throw new AppError('MFA_CODE_INVALID');
      }
    } finally {
      await provider.signOut(result.accessToken);
    }

    const token = randomToken();
    const expiresAt = await db.transaction(async (tx) => {
      const now = clock.now();
      if (emailCode && !(await repo.useEmailCode(tx, emailCode.id, now)))
        throw new AppError('MFA_CODE_INVALID');
      const until = new Date(now.getTime() + REAUTH_TTL_MS);
      await repo.insertReauthGrant(tx, {
        tokenHash: sha256Hex(token),
        sessionId: user.sessionId,
        expiresAt: until,
        now,
      });
      return until;
    });
    await this.recordSuccess(emailHash, meta);
    return { reauthToken: token, expiresAt: expiresAt.toISOString() };
  }

  // --- CR-017 authenticator app switch (RULE-091, FR-112, US-096, UC-025) ---------------------------------

  /** API-008 `Me.authenticatorAppEnabled` (false when the row is missing). */
  async authenticatorAppEnabled(userId: string): Promise<boolean> {
    return (await repo.findUserById(this.deps.db, userId))?.totp_enabled === true;
  }

  /**
   * API-118: switch on, step 1 (no password, no code; owner decision Q-10). Only while the app is off. Every factor
   * the user has at the provider is removed first with the admin key (SEC-020 fix kept: no stale or foreign factor
   * survives, and each off → on gives a new secret). A short provider session is minted on the server only for the
   * enrolment and signed out at once; no provider token is stored. Opens a 10-minute `authenticator_on` challenge
   * bound to this session (a newer start replaces an older one). Nothing changes for the owner until API-119.
   */
  async startAuthenticator(
    user: SessionUser,
  ): Promise<{ challengeToken: string; factorId: string; otpauthUri: string }> {
    const { db, provider, keyring, clock } = this.deps;
    const row = await repo.findUserById(db, user.userId);
    if (!row) throw new AppError('UNAUTHENTICATED');
    if (row.totp_enabled) throw new AppError('CONFLICT');
    for (const factor of await provider.listFactorsAsAdmin(user.userId)) {
      await provider.deleteFactorAsAdmin(user.userId, factor.id);
    }
    const minted = await provider.mintSession(row.email);
    let enrollment: { factorId: string; otpauthUri: string };
    try {
      enrollment = await provider.enrollTotp(minted);
    } finally {
      await provider.signOut(minted);
    }
    const now = clock.now();
    const token = randomToken();
    await db.transaction(async (tx) => {
      await repo.closeOpenChallenges(tx, user.userId, now, ['authenticator_on']);
      await repo.insertChallenge(tx, {
        tokenHash: sha256Hex(token),
        accountId: user.accountId,
        userId: user.userId,
        providerSession: sealToBlob(keyring, NO_PROVIDER_SESSION, `challenge:${user.userId}`),
        expiresAt: new Date(now.getTime() + AUTHENTICATOR_SETUP_TTL_MS),
        now,
        sessionId: user.sessionId,
        enrollFactorId: enrollment.factorId,
      });
    });
    return { challengeToken: token, ...enrollment };
  }

  /**
   * API-119: switch on, step 2: the first app code confirms the scan once. The factor is verified with a freshly
   * minted provider session (signed out at once). A wrong code answers `401 MFA_CODE_INVALID` and is NOT counted
   * towards RULE-066 (no password is involved, EC-143); the 5th wrong code closes the set-up, removes the
   * unconfirmed factor and answers `409 CONFLICT` (the app stays off). No open set-up, or the app already on
   * (another tab, EC-144): `409`. On success, in one transaction: setting on and `mfa_enrolled`. No recovery codes,
   * no alert, no session signed out (Q-12).
   */
  async confirmAuthenticator(
    user: SessionUser,
    challengeToken: string,
    factorId: string,
    code: string,
    meta: RequestMeta,
  ): Promise<{ authenticatorAppEnabled: true }> {
    const { db, provider, clock } = this.deps;
    const challenge = await repo.findOpenChallenge(db, sha256Hex(challengeToken), clock.now(), {
      purpose: 'authenticator_on',
      sessionId: user.sessionId,
      userId: user.userId,
    });
    if (!challenge) throw new AppError('CONFLICT');
    const row = await repo.findUserById(db, user.userId);
    if (!row) throw new AppError('UNAUTHENTICATED');
    if (row.totp_enabled) throw new AppError('CONFLICT');

    let ok = false;
    if (challenge.enroll_factor_id === factorId) {
      const minted = await provider.mintSession(row.email);
      try {
        ok = await provider.verifyTotp(minted, factorId, code);
      } finally {
        await provider.signOut(minted);
      }
    }
    if (!ok) {
      const attempts = await repo.addChallengeAttempt(db, challenge.id);
      if (attempts < AUTHENTICATOR_SETUP_MAX_ATTEMPTS) throw new AppError('MFA_CODE_INVALID');
      await repo.useChallenge(db, challenge.id, clock.now());
      if (challenge.enroll_factor_id) {
        await provider.deleteFactorAsAdmin(user.userId, challenge.enroll_factor_id).catch(() => undefined);
      }
      throw new AppError('CONFLICT');
    }

    await db.transaction(async (tx) => {
      const now = clock.now();
      if (!(await repo.useChallenge(tx, challenge.id, now))) throw new AppError('CONFLICT');
      await repo.closeOpenChallenges(tx, user.userId, now, ['authenticator_on']);
      if (!(await repo.setTotpEnabled(tx, user.userId, true))) throw new AppError('CONFLICT');
      await this.activity(tx, user.accountId, 'mfa_enrolled', meta, {});
    });
    return { authenticatorAppEnabled: true };
  }

  /**
   * API-117: switch off (no warning, no password, no code; owner decision Q-11). Only while the app is on. Every
   * TOTP factor of the user is removed at the provider with the admin key first (any refusal → `503`, nothing
   * changes here); then, in one transaction: setting off, open sign-in challenges (they offered the app) and
   * set-ups closed, `mfa_disabled`. No alert, no session signed out (Q-12).
   */
  async disableAuthenticator(
    user: SessionUser,
    meta: RequestMeta,
  ): Promise<{ authenticatorAppEnabled: false }> {
    const { db, provider, clock } = this.deps;
    const row = await repo.findUserById(db, user.userId);
    if (!row) throw new AppError('UNAUTHENTICATED');
    if (!row.totp_enabled) throw new AppError('CONFLICT');
    for (const factor of await provider.listFactorsAsAdmin(user.userId)) {
      if (factor.type === 'totp') await provider.deleteFactorAsAdmin(user.userId, factor.id);
    }
    await db.transaction(async (tx) => {
      const now = clock.now();
      if (!(await repo.setTotpEnabled(tx, user.userId, false))) throw new AppError('CONFLICT');
      await repo.closeOpenChallenges(tx, user.userId, now, ['sign_in', 'authenticator_on']);
      await this.activity(tx, user.accountId, 'mfa_disabled', meta, {});
    });
    return { authenticatorAppEnabled: false };
  }

  /** Sensitive actions (API-015, API-016, API-019 …) need a fresh re-authentication of this session. */
  async assertRecentReauth(user: SessionUser, token: string | null): Promise<void> {
    if (
      !token ||
      !(await repo.hasReauthGrant(this.deps.db, sha256Hex(token), user.sessionId, this.deps.clock.now()))
    ) {
      throw new AppError('REAUTH_REQUIRED');
    }
  }

  // --- API-123: Supabase Auth Send Email Hook (C-15, C-16, SEC-019) ------------------------------------------

  /**
   * Every e-mail that would let someone in through Supabase directly (magic link, sign-up, invite, recovery,
   * e-mail change, re-authentication, and any type not known as a notification) is refused, so Supabase sends
   * nothing (fail closed); at most one in-app alert per account and hour. Supabase notification types are
   * accepted: "password changed" raises a security alert (in-app + e-mail; the app never changes the password
   * through Supabase in slices B1/B2), e-mail, phone and identity changes raise one too. MFA factor notifications
   * raise none: the owner's own switch causes them (Q-12: the switch sends no alert); a factor enrolled outside
   * the app is caught at the next sign-in (EC-118). The payload's token, hash and links are never read or logged.
   */
  async handleProviderEmail(userId: string | undefined, actionType: string): Promise<ProviderEmailOutcome> {
    const { db, clock } = this.deps;
    const notification = actionType.endsWith('_notification');
    const user = userId ? await repo.findUserById(db, userId) : undefined;
    if (!user) return notification ? 'accepted' : 'refused';
    const alert = (template: SecurityAlertTemplate, dedupeKey: string, email: boolean) =>
      this.deps.notifySecurityAlert?.({
        accountId: user.account_id,
        userId: user.id,
        template,
        dedupeKey,
        email,
      });
    if (!notification) {
      const hour = clock.now().toISOString().slice(0, 13);
      await alert('providerAuthEmailRefused', `provider_email_refused:${user.id}:${hour}`, false);
      return 'refused';
    }
    if (actionType === 'password_changed_notification') {
      await alert('passwordChangedOutside', `provider_password_changed:${randomToken()}`, true);
    } else if (!actionType.startsWith('mfa_factor_')) {
      await alert('providerAccountChanged', `provider_account_changed:${randomToken()}`, true);
    }
    return 'accepted';
  }

  /** Nightly retention (P, CR-017): e-mailed code rows are deleted 24 hours after they expired. */
  async purgeExpiredEmailCodes(accountId: string): Promise<number> {
    const before = new Date(this.deps.clock.now().getTime() - 24 * 3_600_000);
    return repo.purgeExpiredEmailCodes(this.deps.db, accountId, before);
  }

  // --- FR-067 activity log ------------------------------------------------------------------------------

  async activity(
    db: Db,
    accountId: string,
    event: ActivityEvent,
    meta: RequestMeta | null,
    metadata: ActivityMetadata,
  ): Promise<void> {
    const allowed = AUTH_ACTIVITY_METADATA[event];
    const safe = allowed
      ? Object.fromEntries(Object.entries(metadata).filter(([key]) => allowed.includes(key)))
      : metadata;
    await repo.insertActivity(db, {
      accountId,
      event,
      ipHash: meta?.ipHash ?? null,
      userAgent: meta?.userAgent ?? null,
      metadata: safe,
      at: this.deps.clock.now(),
    });
  }
}
