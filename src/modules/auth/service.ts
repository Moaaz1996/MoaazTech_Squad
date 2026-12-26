import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

import {
  BACKUP_CODE_COUNT,
  BACKUP_CODE_LOW,
  newBackupCodes,
  normaliseBackupCode,
  type BackupCodeSet,
} from '@/lib/backup-codes';
import { openBlob, sealToBlob, type Keyring } from '@/lib/crypto/envelope';
import { keyedHash, keyedHashes } from '@/lib/crypto/keyed-hash';
import { randomToken, saltedHash, sha256Hex } from '@/lib/crypto/hash';
import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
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
import {
  meetsPasswordRules,
  orderPasswordReasons,
  passwordRuleReasons,
  samePassword,
  type LeakedPasswordCheck,
  type PasswordReason,
} from './password-policy';
import * as repo from './repo';
import type { ActivityEvent, ActivityMetadata, LoginUser, RequestMeta, SessionUser } from './types';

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
  mfa_backup_code_used: ['codesLeft'],
  mfa_backup_codes_created: ['reason'],
  sign_out: [],
  password_changed: [],
  password_reset: [],
};

/** CR-017 RULE-095: a reset code is valid 10 minutes; after it is accepted the new password must follow within 10. */
export const RESET_STEP_MS = 10 * 60 * 1000;
/** DEV-160: a provider "password changed" notice this soon after the app set the password is the app's own. */
const OWN_PASSWORD_CHANGE_WINDOW_MS = 10 * 60 * 1000;

/** CR-018 RULE-099 / Q-7: the sealed copy of a pending save is kept at most 24 hours. */
export const PASSWORD_SAVE_KEEP_MS = 24 * 3_600_000;
/** CR-018 API-129: a `saveToken` answers until 10 minutes after the result (P). */
export const PASSWORD_SAVE_STATUS_MS = 10 * 60 * 1000;
/** CR-018 (P): the open page asks API-129 every 10 seconds. */
export const PASSWORD_SAVE_POLL_SECONDS = 10;
/**
 * CR-018 (P): the first background check runs after the request's own window (30 s), so it never races the request
 * in the normal case; it also finishes a save whose request ended without writing a result (a crash, DEV-172).
 */
export const PASSWORD_SAVE_FIRST_CHECK_MS = 45 * 1000;
/** CR-018 (P): the background rhythm, every 30 s for 10 minutes after the save started, then every 2 minutes. */
export const PASSWORD_SAVE_FAST_MS = 30 * 1000;
export const PASSWORD_SAVE_FAST_WINDOW_MS = 10 * 60 * 1000;
export const PASSWORD_SAVE_SLOW_MS = 2 * 60 * 1000;
/** SEC-037: the sealed copy of a pending save is padded to a multiple of this many bytes before it is sealed. */
const SEALED_PASSWORD_BLOCK = 64;

/** CR-018 RULE-099: the answer of API-124 and API-128 once the code (and policy) passed. */
export type PasswordSaveResult =
  { result: 'saved' } | { result: 'pending'; saveToken: string; checkAgainAfterSeconds: number };

/** Where a code can come from; a challenge offers `email` and `totp`, a backup code always stands in for `totp`. */
export type SignInMethod = 'email' | 'totp';
export type CodeMethod = SignInMethod | 'backup_code';

export type SecurityAlertTemplate =
  | 'authenticatorRemovedOutside'
  | 'authenticatorRepaired'
  | 'providerAuthEmailRefused'
  | 'passwordChangedOutside'
  | 'providerAccountChanged'
  | 'authenticatorAddedOutside'
  | 'passwordChanged'
  | 'passwordReset'
  | 'passwordNotSaved'
  | 'passwordSaveUnconfirmed'
  | 'backupCodeUsed'
  | 'backupCodeUsedLow';

/** API-123: the hook's answer. `refused` = Supabase sends nothing and returns an error to whoever called it. */
export type ProviderEmailOutcome = 'accepted' | 'refused';

export interface AuthDeps {
  db: Db;
  provider: AuthProvider;
  keyring: Keyring;
  clock: Clock;
  /** Salt for IP and e-mail hashes (IP_HASH_SALT). */
  hashSalt: string;
  /** RULE-065 (CR-020, ADR-038 §2), default 30. */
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
   * CR-017 (RULE-092, Q-17): the app's own known-leaked-password check (Pwned Passwords range API). Missing means
   * "unavailable": the password is accepted with a warning and a log line.
   */
  leakedPasswords?: LeakedPasswordCheck;
  /**
   * CR-017 (RULE-095, TC-354): runs the forgot-password work after the answer was sent, so the answer time does not
   * depend on whether the address has an account. Defaults to running it at once (still never awaited by the answer).
   */
  runAfterResponse?: (task: () => Promise<void>) => void;
  /**
   * CR-018 RULE-099 (P): time-out of one admin update and the waits before the retries in the request (default
   * 7.5 s, then 2 s and 5 s: the request answers within 30 s). Tests pass short values.
   */
  passwordSave?: {
    callTimeoutMs?: number;
    retryDelaysMs?: number[];
    /** First background check after the claim (default 45 s; the e2e build uses a short one). */
    firstCheckMs?: number;
    /** `checkAgainAfterSeconds` of `202` (default 10). */
    pollSeconds?: number;
  };
  /**
   * CR-017 security alerts that are NOT the owner's switch (Q-12: the switch sends none): an authenticator
   * factor found at the identity provider while the app is off (EC-118, a bypass sign), a setting "on" without
   * a factor (EC-119), and what the Supabase Send Email Hook reports (API-123). In-app always; `email: true` also
   * forces the e-mail (retried job). Called inside the change's transaction where there is one.
   */
  notifySecurityAlert?: (
    input: {
      accountId: string | null;
      userId: string;
      template: SecurityAlertTemplate;
      params?: Record<string, number>;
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
  user: LoginUser;
}

/** API-122 `PasswordChangeChallenge` (CR-017): the code itself is never returned (RULE-094). */
export interface PasswordChangeChallenge {
  changeToken: string;
  methods: SignInMethod[];
  emailCodeSent: boolean;
  emailHint: string;
  codeExpiresAt?: string;
  resendAvailableAt?: string;
  expiresAt: string;
  warnings?: 'leaked_password_check_unavailable'[];
}

/** API-125: identical for every address (RULE-095, EC-133). */
export const PASSWORD_RESET_ACCEPTED = { codeExpiresInSeconds: 600 } as const;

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

  private newPasswordKeyCache: Buffer | undefined;

  /** Key of the new-password HMAC of a change attempt (EC-142), derived from the current key encryption key. */
  private get newPasswordKey(): Buffer {
    if (!this.newPasswordKeyCache) {
      const kek = this.deps.keyring.keyFor(this.deps.keyring.currentVersion);
      if (!kek) throw new Error('keyring has no current key');
      this.newPasswordKeyCache = createHmac('sha256', kek).update('msq-auth-new-password-v1').digest();
    }
    return this.newPasswordKeyCache;
  }

  /** Binds the new password to one change attempt: the attempt's token is part of the MAC (never stored). */
  private newPasswordHmac(changeToken: string, newPassword: string): string {
    return createHmac('sha256', this.newPasswordKey)
      .update(`${changeToken}\u0000${newPassword}`)
      .digest('hex');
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
      if (user) await this.securityEvent(tx, user.account_id, user.id, 'sign_in_failed', meta, {});
      const failures = await repo.countRecentFailures(
        tx,
        emailHash,
        new Date(now.getTime() - LOCKOUT_WINDOW_MS),
      );
      if (failures >= LOCKOUT_THRESHOLD) {
        const until = new Date(now.getTime() + LOCKOUT_DURATION_MS);
        await repo.setLockout(tx, emailHash, until);
        if (user) {
          await this.securityEvent(tx, user.account_id, user.id, 'lockout', meta, { durationMinutes: 15 });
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
    user: { id: string; account_id: string | null; email: string },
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
    const context = await repo.mailContext(db, user.id, user.account_id);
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

  // --- Backup codes (RULE-136; ADR-004 rev 3c, API-219, API-220) ------------------------------------------

  private backupCodeValue(userId: string, code: string): string {
    return `${userId}:${code.replace('-', '')}`;
  }

  /** The unused code of this login that was typed, or undefined. It is used up in the success transaction. */
  private async matchBackupCode(userId: string, typed: string): Promise<string | undefined> {
    const code = normaliseBackupCode(typed);
    if (!code) return undefined;
    const hashes = keyedHashes(this.deps.keyring, 'mfa_backup_code', this.backupCodeValue(userId, code));
    return repo.findUnusedBackupCode(this.deps.db, userId, hashes);
  }

  /** Uses the code up (once, also for two requests at the same moment), writes it down and alerts the person. */
  private async spendBackupCode(
    tx: Db,
    login: { accountId: string | null; userId: string },
    codeId: string,
    meta: RequestMeta,
  ): Promise<void> {
    if (!(await repo.spendBackupCode(tx, codeId, this.deps.clock.now())))
      throw new AppError('MFA_CODE_INVALID');
    const { remaining } = await repo.backupCodeStatus(tx, login.userId);
    await this.securityEvent(tx, login.accountId, login.userId, 'mfa_backup_code_used', meta, {
      codesLeft: remaining,
    });
    await this.deps.notifySecurityAlert?.(
      {
        ...login,
        template: remaining <= BACKUP_CODE_LOW ? 'backupCodeUsedLow' : 'backupCodeUsed',
        params: { left: remaining },
        dedupeKey: `backup_code_used:${codeId}`,
        email: true,
      },
      tx,
    );
  }

  /** A new set replaces the old one. The codes exist in plain text only here and in the one answer that shows them. */
  private async makeBackupCodes(
    tx: Db,
    user: LoginUser,
    reason: 'enrolled' | 'regenerated',
    meta: RequestMeta,
  ): Promise<BackupCodeSet> {
    const now = this.deps.clock.now();
    const codes = newBackupCodes();
    const hashes = codes.map((code) =>
      keyedHash(this.deps.keyring, 'mfa_backup_code', this.backupCodeValue(user.userId, code)),
    );
    await repo.replaceBackupCodes(tx, user.userId, randomUUID(), hashes, now);
    await this.securityEvent(tx, user.accountId, user.userId, 'mfa_backup_codes_created', meta, { reason });
    return { codes, createdAt: now.toISOString() };
  }

  /** API-219: how many are left, never the codes. */
  async backupCodeStatus(userId: string) {
    const [authenticatorAppEnabled, { remaining, created_at }] = await Promise.all([
      this.authenticatorAppEnabled(userId),
      repo.backupCodeStatus(this.deps.db, userId),
    ]);
    return {
      authenticatorAppEnabled,
      remaining,
      total: BACKUP_CODE_COUNT,
      createdAt: created_at ? new Date(created_at).toISOString() : null,
      lowWarning: authenticatorAppEnabled && remaining <= BACKUP_CODE_LOW,
    };
  }

  /** API-220: password and code first (API-007), and only while the app is on. */
  async newBackupCodes(
    user: LoginUser,
    reauthToken: string | null,
    meta: RequestMeta,
  ): Promise<BackupCodeSet> {
    await this.assertRecentReauth(user, reauthToken);
    return this.deps.db.transaction(async (tx) => {
      if (!(await repo.lockAppState(tx, user.userId))) throw new AppError('CONFLICT');
      return this.makeBackupCodes(tx, user, 'regenerated', meta);
    });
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
        await this.securityEvent(tx, user.account_id, user.id, 'mfa_disabled', meta, {
          reason: 'provider_factor_removed',
        });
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
        await this.securityEvent(tx, user.account_id, user.id, 'mfa_disabled', meta, {
          reason: 'no_provider_factor',
        });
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
      if (result.ok && !user && (await repo.loginDeactivated(db, result.userId))) {
        await provider.signOut(result.accessToken);
        throw new AppError('LOGIN_DEACTIVATED'); // EC-211: only after the right password
      }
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
      // RULE-096 (amended by CR-018, A-6): checked here, in memory, against RULE-097; only the yes/no result is kept
      // (never the password, its length or which rule failed).
      passwordChangeRequired: !meetsPasswordRules(password),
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
    method: CodeMethod,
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
    let backupCode: string | undefined;
    let ok = false;
    if (method !== 'email') {
      if (!user.totp_enabled || accessToken === NO_PROVIDER_SESSION) throw new AppError('MFA_CODE_INVALID');
      // SEC-033 (closes SEC-030 here): at most 5 app or backup codes per sign-in attempt, claimed before the comparison.
      if (!(await repo.claimAppCodeEntry(db, challenge.id, clock.now())))
        throw new AppError('MFA_CODE_INVALID');
      if (method === 'backup_code') {
        backupCode = await this.matchBackupCode(user.id, code);
        ok = backupCode !== undefined;
      } else {
        const factor = verifiedTotp(await provider.listFactors(accessToken));
        ok = factor !== undefined && (await provider.verifyTotp(accessToken, factor.id, code));
      }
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
      if (backupCode)
        await this.spendBackupCode(tx, { accountId: user.account_id, userId: user.id }, backupCode, meta);
      await repo.supersedeOpenEmailCodes(tx, 'sign_in', { challengeId: challenge.id }, now);
      return this.createSession(
        tx,
        user,
        meta,
        { method: method === 'email' ? 'email_code' : method },
        challenge.password_change_required === true,
      );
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
    passwordChangeRequired: boolean,
  ): Promise<NewSession> {
    const token = randomToken();
    const sessionId = await repo.insertSession(tx, {
      accountId: user.account_id,
      userId: user.id,
      tokenHash: sha256Hex(token),
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
      now: this.deps.clock.now(),
      passwordChangeRequired,
    });
    await this.securityEvent(tx, user.account_id, user.id, 'sign_in', meta, activityMeta);
    return {
      token,
      user: {
        sessionId,
        userId: user.id,
        accountId: user.account_id,
        email: user.email,
        role: user.role,
        passwordChangeRequired,
      },
    };
  }

  // --- Every authenticated request (RULE-065: 30-minute idle and 12-hour maximum) ---------------------

  /**
   * `background`: the request is on the closed list of requests a tab sends by itself (`session-activity.ts`,
   * SEC-082): it is answered while the session lives and never moves the idle deadline.
   */
  async authenticate(
    token: string | undefined,
    options: { background?: boolean } = {},
  ): Promise<SessionUser> {
    return this.withAccount(await this.authenticateLogin(token, options));
  }

  /**
   * CR-020 C1 (EC-185, RULE-109): the database decides at each request whether the login may still open the session's
   * account (active membership, allowed account state).
   */
  withAccount(user: LoginUser): SessionUser {
    const { accountId, role } = user;
    if (!accountId || !role) throw new AppError('MEMBERSHIP_ENDED');
    return { ...user, accountId, role };
  }

  /** The same session checks for the requests about the login itself, which need no account (CR-020 C2b, TC-400). */
  async authenticateLogin(
    token: string | undefined,
    options: { background?: boolean } = {},
  ): Promise<LoginUser> {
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
    const touch = !options.background && idleMs >= TOUCH_INTERVAL_MS;
    if (touch) await repo.touchSession(db, row.session_id, now);
    return {
      sessionId: row.session_id,
      userId: row.id,
      accountId: row.role ? row.account_id : null,
      email: row.email,
      role: row.role,
      passwordChangeRequired: row.password_change_required === true,
      accountDeleteAfter: row.role && row.account_delete_after ? new Date(row.account_delete_after) : null,
      loginDeleteAfter: row.login_delete_after ? new Date(row.login_delete_after) : null,
      endsAt: new Date(
        Math.min(
          (touch ? now : new Date(row.last_activity_at)).getTime() + idleMinutes * 60 * 1000,
          new Date(row.created_at).getTime() + maxSessionHours * 3_600_000,
        ),
      ),
    };
  }

  // --- CR-020 C2: what the sign-up and account services need from the sign-in service --------------------

  /** RULE-097 for a first password (every failed rule at once, and the known-leaked list). */
  async newPasswordReasons(password: string): Promise<PasswordReason[]> {
    return (await this.policyReasons(password, undefined, { sameAsCurrent: false })).reasons;
  }

  /** The keyed hash of an e-mailed code (RULE-094); the sign-up code lives in `identity.signup_pending`. */
  hashCode(purpose: EmailCodePurpose, code: string): string {
    return hashEmailCode(this.codeKey, purpose, code);
  }

  /** Salted hash of an address, for limits (the address itself is never a key). */
  addressHash(email: string): string {
    return this.emailHash(email);
  }

  /** API-131: a finished sign-up counts as the first sign-in (password and e-mailed code). */
  async openFirstSession(userId: string, meta: RequestMeta): Promise<NewSession> {
    const user = await repo.findUserById(this.deps.db, userId);
    if (!user) throw new AppError('SERVICE_UNAVAILABLE');
    return this.deps.db.transaction((tx) =>
      this.createSession(tx, user, meta, { method: 'email_code' }, false),
    );
  }

  // --- CR-020 C2 (API-135, API-137; ADR-038 §2) ----------------------------------------------------------

  /** The accounts this login is an active member of (one login only, SEC-070). */
  async myAccounts(userId: string): Promise<{ accounts: repo.MyAccountRow[]; lastAccountId: string | null }> {
    const [accounts, lastAccountId] = await Promise.all([
      repo.myAccounts(this.deps.db, userId),
      repo.lastAccountId(this.deps.db, userId),
    ]);
    return { accounts, lastAccountId };
  }

  mySubscriptions(userId: string): Promise<repo.MySubscriptionRow[]> {
    return repo.mySubscriptions(this.deps.db, userId);
  }

  /**
   * The session now points to this account; it is also the one the next sign-in opens. Not a member (any more) or
   * unknown: the same `404`. A member of an account that cannot be opened: the message of its state.
   */
  async openAccount(user: LoginUser, accountId: string, meta: RequestMeta): Promise<repo.MyAccountRow> {
    const target = (await repo.myAccounts(this.deps.db, user.userId)).find((a) => a.account_id === accountId);
    if (!target) throw new AppError('NOT_FOUND');
    if (!target.can_open)
      throw new AppError(target.state === 'deleting' ? 'ACCOUNT_DELETING' : 'ACCOUNT_DEACTIVATED');
    if (accountId === user.accountId) return target;
    await this.deps.db.transaction(async (tx) => {
      await repo.setSessionAccount(tx, user, accountId);
      await repo.insertLoginActivity(tx, {
        userId: user.userId,
        event: 'account_opened',
        accountId,
        meta,
        now: this.deps.clock.now(),
      });
    });
    return target;
  }

  /** RULE-122: deleting or restoring the login is written in the activity of the login itself. */
  async loginActivity(
    tx: Db,
    userId: string,
    event: 'login_deleted' | 'login_restored',
    meta: RequestMeta,
  ): Promise<void> {
    await repo.insertLoginActivity(tx, { userId, event, accountId: null, meta, now: this.deps.clock.now() });
  }

  /**
   * CR-017 RULE-096 (amended by CR-018): the route guard. A session opened with a password that does not meet RULE-097 may only use the
   * change-password steps, the own profile (GET) and sign-out; everything else answers `403 PASSWORD_CHANGE_REQUIRED`.
   */
  assertPasswordChangeNotRequired(user: LoginUser): void {
    if (user.passwordChangeRequired) throw new AppError('PASSWORD_CHANGE_REQUIRED');
  }

  // --- CR-012 API-008 / API-113 (FR-102, RULE-081) ---------------------------------------------------------

  /** The owner's display name for the app's own screens only (D-2: never for AI providers, Telegram or e-mails). */
  async displayName(userId: string): Promise<string | null> {
    return repo.findDisplayName(this.deps.db, userId);
  }

  /** CR-020 C2b: language and time zone of a login without an open account (those of the account used last). */
  preferences(userId: string): Promise<{ language: 'ar' | 'en'; timeZone: string }> {
    return repo.mailContext(this.deps.db, userId, null);
  }

  /** API-113: stores the normalised name (null clears it) and logs the field name only (NFR-008). */
  async setDisplayName(user: LoginUser, displayName: string | null, meta: RequestMeta): Promise<void> {
    await this.deps.db.transaction(async (tx) => {
      await repo.updateDisplayName(tx, user.userId, displayName);
      await this.securityEvent(tx, user.accountId, user.userId, 'settings_changed', meta, {
        fields: 'displayName',
      });
    });
  }

  // --- API-006 ------------------------------------------------------------------------------------------

  async signOut(user: LoginUser, meta: RequestMeta): Promise<void> {
    await this.deps.db.transaction(async (tx) => {
      await repo.revokeSession(tx, user.sessionId, this.deps.clock.now());
      await this.securityEvent(tx, user.accountId, user.userId, 'sign_out', meta, {});
    });
  }

  // --- API-121 ------------------------------------------------------------------------------------------

  /**
   * A code by e-mail for a signed-in step. `reauthenticate` (API-007): bound to this session; refused while a
   * password change is forced (RULE-096). `change_password` (CR-017 B3): needs the `changeToken` of an open change
   * attempt of this session (API-122), otherwise `409 CONFLICT`; the code is bound to that attempt and session, and
   * the attempt stays open 10 minutes after it (at most 30 after API-122). Locked: `423`; limits: `429`; e-mail
   * down: `503 EMAIL_CODE_NOT_SENT`.
   */
  async sendEmailCode(
    user: LoginUser,
    purpose: 'reauthenticate' | 'change_password',
    changeToken?: string,
  ): Promise<EmailCodeSent> {
    if (purpose === 'change_password') {
      const attempt = changeToken ? await this.openChangeAttempt(user, changeToken) : undefined;
      if (!attempt) throw new AppError('CONFLICT');
      await this.assertNotLocked(this.emailHash(user.email));
      const sent = await this.issueEmailCode(
        { id: user.userId, account_id: user.accountId, email: user.email },
        'change_password',
        { challengeId: attempt.id, sessionId: user.sessionId },
      );
      await repo.extendChallenge(this.deps.db, attempt.id, new Date(sent.expiresAt));
      return sent;
    }
    this.assertPasswordChangeNotRequired(user);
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
    user: LoginUser,
    password: string,
    method: CodeMethod,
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
    let backupCode: string | undefined;
    try {
      let ok = false;
      if (method === 'backup_code') {
        if (!row.totp_enabled) throw new AppError('MFA_CODE_INVALID');
        backupCode = await this.matchBackupCode(user.userId, code);
        ok = backupCode !== undefined;
      } else if (method === 'totp') {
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
      if (backupCode)
        await this.spendBackupCode(tx, { accountId: user.accountId, userId: user.userId }, backupCode, meta);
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
    user: LoginUser,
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
   * (another tab, EC-144): `409`. On success, in one transaction: setting on, `mfa_enrolled` and 10 new
   * backup codes, shown once (RULE-136). No alert, no session signed out (Q-12).
   */
  async confirmAuthenticator(
    user: LoginUser,
    challengeToken: string,
    factorId: string,
    code: string,
    meta: RequestMeta,
  ): Promise<{ authenticatorAppEnabled: true; backupCodes: BackupCodeSet }> {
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

    const backupCodes = await db.transaction(async (tx) => {
      const now = clock.now();
      if (!(await repo.useChallenge(tx, challenge.id, now))) throw new AppError('CONFLICT');
      await repo.closeOpenChallenges(tx, user.userId, now, ['authenticator_on']);
      if (!(await repo.setTotpEnabled(tx, user.userId, true))) throw new AppError('CONFLICT');
      await this.securityEvent(tx, user.accountId, user.userId, 'mfa_enrolled', meta, {});
      return this.makeBackupCodes(tx, user, 'enrolled', meta);
    });
    return { authenticatorAppEnabled: true, backupCodes };
  }

  /**
   * API-117: switch off (no warning, no password, no code; owner decision Q-11). Only while the app is on. Every
   * TOTP factor of the user is removed at the provider with the admin key first (any refusal → `503`, nothing
   * changes here); then, in one transaction: setting off, open sign-in challenges (they offered the app) and
   * set-ups closed, `mfa_disabled`. No alert, no session signed out (Q-12).
   */
  async disableAuthenticator(
    user: LoginUser,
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
      await this.securityEvent(tx, user.accountId, user.userId, 'mfa_disabled', meta, {});
    });
    return { authenticatorAppEnabled: false };
  }

  // --- CR-017 B3: change password (RULE-092; API-122, API-121 change_password, API-124) -----------------------

  /** The open change attempt of this session for a `changeToken` (API-121, API-124), or undefined. */
  private async openChangeAttempt(
    user: LoginUser,
    changeToken: string,
  ): Promise<repo.ChallengeRow | undefined> {
    return repo.findOpenChallenge(this.deps.db, sha256Hex(changeToken), this.deps.clock.now(), {
      purpose: 'password_change',
      sessionId: user.sessionId,
      userId: user.userId,
    });
  }

  /**
   * RULE-092 policy at the check step: 8..64 characters, not the current password, not a known leaked password.
   * Every failed rule is collected; the leaked-password list being unreachable is a warning (Q-17), logged without
   * any part of the password.
   */
  /**
   * CR-018 RULE-097 / RULE-098: every failed rule (the shared definition, the same as the browser's), then "not the
   * current password" and the leaked-password check (server only). The leaked check runs only for a password that
   * meets every rule (otherwise it is refused anyway; nothing is sent for it). Ordered as `Problem.reasons`.
   */
  private async policyReasons(
    newPassword: string,
    confirm: string | undefined,
    current: { password: string } | { sameAsCurrent: boolean },
  ): Promise<{ reasons: PasswordReason[]; checkUnavailable: boolean }> {
    const reasons: PasswordReason[] = passwordRuleReasons(newPassword, confirm);
    const same = 'password' in current ? samePassword(newPassword, current.password) : current.sameAsCurrent;
    if (same) reasons.push('same_as_current');
    let checkUnavailable = false;
    if (meetsPasswordRules(newPassword)) {
      const leaked = this.deps.leakedPasswords
        ? await this.deps.leakedPasswords.check(newPassword)
        : ('unavailable' as const);
      if (leaked === 'leaked') reasons.push('found_in_breach');
      if (leaked === 'unavailable') {
        checkUnavailable = true;
        logger.warn({ event: 'auth.leaked_password_check_unavailable' });
      }
    }
    return { reasons: orderPasswordReasons(reasons), checkUnavailable };
  }

  private static tooWeak(reasons: PasswordReason[]): AppError {
    return new AppError('PASSWORD_TOO_WEAK', { extensions: { reasons } });
  }

  /**
   * API-122 (owner decision Q-15: checks first, then the code). Lockout first (RULE-066). The current password is
   * checked at the identity provider: wrong → `401 INVALID_CREDENTIALS`, counted, and **no code is sent**. Then the
   * policy (`422 PASSWORD_TOO_WEAK` with every reason, not counted). On success a change attempt opens, bound to
   * this session (an older open attempt of the person closes), holding the encrypted provider session of the check
   * and a keyed hash of the new password (never the password). App off: the `change_password` code is e-mailed at
   * once (sending fails → the attempt closes and `503 EMAIL_CODE_NOT_SENT`, EC-152). App on: no e-mail until the
   * owner chooses (API-121) or uses the app. Allowed while a change is forced (RULE-096).
   */
  async startPasswordChange(
    user: LoginUser,
    currentPassword: string,
    newPassword: string,
    confirmPassword: string,
    meta: RequestMeta,
  ): Promise<PasswordChangeChallenge> {
    const { db, provider, keyring, clock } = this.deps;
    const row = await repo.findUserById(db, user.userId);
    if (!row) throw new AppError('UNAUTHENTICATED');
    const emailHash = this.emailHash(user.email);
    await this.assertNotLocked(emailHash);
    // CR-018 RULE-099 / EC-167: no new change while an earlier save of this person is still being checked.
    if (await repo.hasPendingPasswordSave(db, user.userId)) throw new AppError('PASSWORD_SAVE_PENDING');

    const result = await provider.signInWithPassword(user.email, currentPassword);
    if (!result.ok || result.userId !== user.userId) {
      if (result.ok) await provider.signOut(result.accessToken);
      await this.recordFailure(emailHash, meta, row);
      throw new AppError('INVALID_CREDENTIALS');
    }
    let keepProviderSession = false;
    try {
      const { reasons, checkUnavailable } = await this.policyReasons(newPassword, confirmPassword, {
        password: currentPassword,
      });
      if (reasons.length > 0) throw AuthService.tooWeak(reasons);
      const appOn = row.totp_enabled && verifiedTotp(result.factors) !== undefined;

      const now = clock.now();
      const token = randomToken();
      const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);
      const challengeId = await db.transaction(async (tx) => {
        await repo.closeOpenChallenges(tx, user.userId, now, ['password_change']);
        return repo.insertChallenge(tx, {
          tokenHash: sha256Hex(token),
          accountId: user.accountId,
          userId: user.userId,
          // TD-070 / SEC-031: the provider session is kept only for the app-code check (app on); the password is set
          // with the admin update, so with the app off nothing is kept and the session is signed out below.
          providerSession: sealToBlob(
            keyring,
            appOn ? result.accessToken : NO_PROVIDER_SESSION,
            `challenge:${user.userId}`,
          ),
          expiresAt,
          now,
          sessionId: user.sessionId,
          purpose: 'password_change',
          newPasswordHmac: this.newPasswordHmac(token, newPassword),
        });
      });
      keepProviderSession = appOn;
      const answer: PasswordChangeChallenge = {
        changeToken: token,
        methods: appOn ? ['totp', 'email'] : ['email'],
        emailCodeSent: false,
        emailHint: maskEmail(user.email),
        expiresAt: expiresAt.toISOString(),
        ...(checkUnavailable ? { warnings: ['leaked_password_check_unavailable' as const] } : {}),
      };
      if (appOn) return answer;
      try {
        const sent = await this.issueEmailCode(
          { id: user.userId, account_id: user.accountId, email: user.email },
          'change_password',
          { challengeId, sessionId: user.sessionId },
        );
        const until = await repo.extendChallenge(db, challengeId, new Date(sent.expiresAt));
        return {
          ...answer,
          emailCodeSent: true,
          codeExpiresAt: sent.expiresAt,
          resendAvailableAt: sent.resendAvailableAt,
          expiresAt: until.toISOString(),
        };
      } catch (error) {
        if (error instanceof AppError && error.code === 'RATE_LIMITED') {
          // RULE-090 limits: the attempt stays open; "Send a new code" (API-121) works once the limit allows.
          const at = new Date(now.getTime() + (error.retryAfterSeconds ?? 60) * 1000);
          return { ...answer, resendAvailableAt: at.toISOString() };
        }
        // EC-152: no code could be sent: the attempt closes and nothing changes.
        await repo.useChallenge(db, challengeId, clock.now());
        keepProviderSession = false;
        throw error;
      }
    } finally {
      if (!keepProviderSession) await provider.signOut(result.accessToken);
    }
  }

  /**
   * API-124: the code confirms the change. A wrong code counts towards RULE-066 (5 wrong entries end an e-mailed
   * code). A new password different from the one checked at API-122 closes the attempt (`409`, start again, not
   * counted, EC-142); a closed or expired attempt is `409` (EC-141). Then the new password is saved with a certain
   * result (CR-018 RULE-099, `saveNewPassword`): `saved` (every session ends, this one included, activity, alert),
   * `pending` (`202`, the background check finishes it) or a refusal (`422` / `503 PASSWORD_NOT_SAVED`, nothing else).
   * Telegram links are not sessions and stay.
   */
  async confirmPasswordChange(
    user: LoginUser,
    changeToken: string,
    method: CodeMethod,
    code: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<PasswordSaveResult> {
    const { db, provider, keyring, clock } = this.deps;
    const attempt = await this.openChangeAttempt(user, changeToken);
    if (!attempt) throw new AppError('CONFLICT');
    const row = await repo.findUserById(db, user.userId);
    if (!row) throw new AppError('UNAUTHENTICATED');
    const emailHash = this.emailHash(user.email);
    await this.assertNotLocked(emailHash);

    const expected = Buffer.from(attempt.new_password_hmac ?? '', 'hex');
    const actual = Buffer.from(this.newPasswordHmac(changeToken, newPassword), 'hex');
    const accessToken = openBlob(keyring, attempt.provider_session, `challenge:${user.userId}`).toString(
      'utf8',
    );
    if (expected.length !== 32 || !timingSafeEqual(expected, actual)) {
      // EC-142: the attempt closes (start again); its provider session is signed out. Not counted.
      await repo.useChallenge(db, attempt.id, clock.now());
      if (accessToken !== NO_PROVIDER_SESSION) await provider.signOut(accessToken);
      throw new AppError('CONFLICT', {
        detail: 'The new password differs from the checked one. Start again.',
      });
    }

    let emailCode: repo.ActiveEmailCode | undefined;
    let backupCode: string | undefined;
    let ok = false;
    if (method !== 'email') {
      // B1 convention: `totp` while the app is off (or was off at API-122) is refused and not counted.
      if (!row.totp_enabled || accessToken === NO_PROVIDER_SESSION) throw new AppError('MFA_CODE_INVALID');
      // SEC-033: at most 5 app or backup codes per change attempt, claimed before the comparison.
      if (!(await repo.claimAppCodeEntry(db, attempt.id, clock.now())))
        throw new AppError('MFA_CODE_INVALID');
      if (method === 'backup_code') {
        backupCode = await this.matchBackupCode(user.userId, code);
        ok = backupCode !== undefined;
      } else {
        const factor = verifiedTotp(await provider.listFactors(accessToken));
        ok = factor !== undefined && (await provider.verifyTotp(accessToken, factor.id, code));
      }
    } else {
      emailCode = await this.matchEmailCode(
        user.userId,
        'change_password',
        { challengeId: attempt.id, sessionId: user.sessionId },
        code,
      );
      ok = emailCode !== undefined;
    }
    if (!ok) {
      // RULE-066: a wrong code counts (the attempt stays open for another try until the code or attempt ends).
      await this.recordFailure(emailHash, meta, row);
      throw new AppError('MFA_CODE_INVALID');
    }

    let result: PasswordSaveResult;
    try {
      // SEC-031: the admin update, not `PUT /user`. GoTrue refuses `PUT /user` with an AAL1 session whenever the
      // person has a verified factor (`insufficient_aal`), which is the case with the app on and the e-mailed code
      // chosen; the admin update runs the same provider password policy (`checkPasswordStrength`) and signs out
      // every provider session. "Not the current one" was checked at API-122 with the verified current password.
      result = await this.saveNewPassword(
        { accountId: user.accountId, userId: user.userId, challengeId: attempt.id, kind: 'password_changed' },
        { emailCode, backupCode },
        newPassword,
        meta,
      );
    } finally {
      // The attempt is closed whatever the outcome; the provider session of API-122 is no longer needed.
      if (accessToken !== NO_PROVIDER_SESSION) await provider.signOut(accessToken);
    }
    await this.recordSuccess(emailHash, meta);
    return result;
  }

  /** AES-256-GCM additional data of the sealed copy: bound to one attempt and one person (CR-018 §3.6 option A). */
  private static saveAad(challengeId: string, userId: string): string {
    return `password-save:${challengeId}:${userId}`;
  }

  /**
   * SEC-037 (CR-018 B3b security review): AES-GCM keeps the length of what it seals, so the sealed copy would tell
   * anyone who can read the table (or a backup) the exact length of the new password. The password is sealed as
   * `2-byte length | password | zero bytes`, padded to a multiple of 64 bytes (every RULE-097 password: one size).
   */
  private static padForSeal(password: string): Buffer {
    const bytes = Buffer.from(password, 'utf8');
    const size = Math.ceil((bytes.byteLength + 2) / SEALED_PASSWORD_BLOCK) * SEALED_PASSWORD_BLOCK;
    const padded = Buffer.alloc(size);
    padded.writeUInt16BE(bytes.byteLength, 0);
    bytes.copy(padded, 2);
    bytes.fill(0);
    return padded;
  }

  private static unpadSealed(padded: Buffer): string {
    const length = padded.byteLength >= 2 ? padded.readUInt16BE(0) : -1;
    if (length < 0 || padded.byteLength < 2 + length) throw new Error('SEALED_COPY_MALFORMED');
    return padded.subarray(2, 2 + length).toString('utf8');
  }

  /**
   * CR-018 RULE-099 (replaces DEV-170 in both its forms; owner decisions D-1..D-4, Q-6 option A): the result of
   * saving a new password is never left unknown. Shared by change (API-124) and reset (API-128).
   *   1. One transaction (per-person lock): `409 PASSWORD_SAVE_PENDING` while another save of this person is pending
   *      (EC-167); the attempt is claimed (exactly one of two parallel confirmations wins, EC-125) and the save
   *      starts `pending` with the new password sealed with the key-encryption key, a fresh `saveToken` (only its
   *      hash is stored), a 24-hour deadline and the first background check (`auth.password_save_check`, 45 s).
   *   2. The admin update, retried with the same password while the provider gives no answer (time-out, network
   *      failure, 408, 409, 429, 5xx): up to 3 calls, the request answers within 30 s (P). Setting the same password
   *      again is idempotent in effect, so a `2xx` to any call means the new password is in effect; after a call
   *      without an answer, `same_password` also means it is in effect.
   *   3. `2xx` → `saved` (`finishPasswordSave`: every session ends, activity, alert in-app + e-mail, sealed copy
   *      deleted, exactly once). A definite refusal → `not_saved` (sealed copy deleted; a reset stays usable) and
   *      `422 PASSWORD_TOO_WEAK` (provider policy) or `503 PASSWORD_NOT_SAVED`. Still no answer → `pending`: `202`
   *      with the `saveToken`; the background check finishes it (`checkPasswordSave`).
   * The password is only ever in memory and in the sealed copy; it is never logged, returned or in a job payload.
   */
  private async saveNewPassword(
    args: {
      accountId: string | null;
      userId: string;
      challengeId: string;
      kind: 'password_changed' | 'password_reset';
    },
    { emailCode, backupCode }: { emailCode?: repo.ActiveEmailCode; backupCode?: string },
    newPassword: string,
    meta: RequestMeta,
  ): Promise<PasswordSaveResult> {
    const { db, provider, keyring, clock } = this.deps;
    const saveToken = randomToken();
    const padded = AuthService.padForSeal(newPassword);
    const sealedPassword = sealToBlob(keyring, padded, AuthService.saveAad(args.challengeId, args.userId));
    padded.fill(0);
    await db.transaction(async (tx) => {
      await repo.lockPasswordSaves(tx, args.userId);
      if (await repo.hasPendingPasswordSave(tx, args.userId)) throw new AppError('PASSWORD_SAVE_PENDING');
      const now = clock.now();
      const claimed = await repo.claimPasswordAttempt(tx, args.challengeId, now, {
        tokenHash: sha256Hex(saveToken),
        deadline: new Date(now.getTime() + PASSWORD_SAVE_KEEP_MS),
        sealedPassword,
      });
      if (!claimed) throw new AppError(args.kind === 'password_changed' ? 'CONFLICT' : 'MFA_CODE_INVALID');
      if (emailCode && !(await repo.useEmailCode(tx, emailCode.id, now)))
        throw new AppError('MFA_CODE_INVALID');
      if (backupCode)
        await this.spendBackupCode(tx, { accountId: args.accountId, userId: args.userId }, backupCode, meta);
      const firstCheckMs = this.deps.passwordSave?.firstCheckMs ?? PASSWORD_SAVE_FIRST_CHECK_MS;
      await repo.enqueuePasswordSaveCheck(tx, args, new Date(now.getTime() + firstCheckMs), now);
    });

    const { callTimeoutMs = 7_500, retryDelaysMs = [2_000, 5_000] } = this.deps.passwordSave ?? {};
    let answer: 'saved' | PasswordReason[] | undefined;
    for (let call = 0; call <= retryDelaysMs.length && answer === undefined; call += 1) {
      if (call > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[call - 1]));
        // The background check may have finished it meanwhile (it never runs this early in the normal case).
        const state = await repo.saveStateOf(db, args.challengeId);
        if (state !== 'pending') return this.savedOrThrow(state, []);
      }
      try {
        const outcome = await provider.setPasswordAsAdmin(args.userId, newPassword, {
          timeoutMs: callTimeoutMs,
        });
        if (outcome.ok || (call > 0 && outcome.reasons.includes('same_as_current'))) answer = 'saved';
        else answer = outcome.reasons;
      } catch {
        logger.warn({ event: 'auth.password_update_no_answer', kind: args.kind, call: call + 1 });
      }
    }

    if (answer === undefined) {
      logger.warn({ event: 'auth.password_save_pending', kind: args.kind });
      return { result: 'pending', saveToken, checkAgainAfterSeconds: this.pollSeconds };
    }
    try {
      const state = await this.finishPasswordSave(
        args.challengeId,
        answer === 'saved' ? 'saved' : 'not_saved',
        meta,
        false,
      );
      return this.savedOrThrow(state, answer === 'saved' ? [] : answer);
    } catch (error) {
      if (error instanceof AppError) throw error;
      // The answer is known but could not be written (database): the save stays pending and the background check
      // (first run 45 s after the claim) sends the same update again and writes the result.
      logger.error({ event: 'auth.password_save_finish_deferred', kind: args.kind });
      return { result: 'pending', saveToken, checkAgainAfterSeconds: this.pollSeconds };
    }
  }

  private get pollSeconds(): number {
    return this.deps.passwordSave?.pollSeconds ?? PASSWORD_SAVE_POLL_SECONDS;
  }

  /** Maps a written result to the answer: saved → `200`; not saved → `422` (provider policy) or `503`. */
  private savedOrThrow(
    state: repo.SaveState | null | undefined,
    reasons: PasswordReason[],
  ): PasswordSaveResult {
    if (state === 'saved') return { result: 'saved' };
    if (reasons.length > 0) throw AuthService.tooWeak(orderPasswordReasons(reasons));
    throw new AppError('PASSWORD_NOT_SAVED', {
      detail: 'Your password was not changed. Try again.',
    });
  }

  /**
   * CR-018 RULE-099: writes the result exactly once (EC-169), in one transaction, and returns the state the save
   * ended in (also when another run wrote it first). Saved: every session of the person ends (this one included),
   * re-authentication grants, open challenges and codes close, activity `password_changed` / `password_reset`, alert
   * in-app and by e-mail (Q-16). Not saved: nothing else; a reset reopens for another password while it is still
   * open; a change decided in the background gets the in-app notice of Q-8 (no e-mail). The sealed copy is deleted in
   * the same statement and the queued checks are cancelled.
   */
  private async finishPasswordSave(
    challengeId: string,
    state: 'saved' | 'not_saved',
    meta: RequestMeta | null,
    background: boolean,
  ): Promise<repo.SaveState | null | undefined> {
    const { db, clock } = this.deps;
    return db.transaction(async (tx) => {
      const now = clock.now();
      const save = await repo.finishPasswordSave(tx, challengeId, state, now);
      if (!save) return repo.saveStateOf(tx, challengeId);
      const kind = save.purpose === 'password_change' ? 'password_changed' : 'password_reset';
      if (state === 'saved') {
        await repo.endEverySession(tx, save.user_id, now);
        await this.securityEvent(tx, save.account_id, save.user_id, kind, meta, {});
        await this.deps.notifySecurityAlert?.(
          {
            accountId: save.account_id,
            userId: save.user_id,
            template: kind === 'password_changed' ? 'passwordChanged' : 'passwordReset',
            dedupeKey: `${kind}:${challengeId}`,
            email: true,
          },
          tx,
        );
      } else if (save.purpose === 'password_reset') {
        // The reset stays usable for another password until it expires (Q-8: the reset page shows the result).
        await repo.reopenPasswordAttempt(tx, challengeId);
      } else {
        // DEV-160: the app did not set the password; a later provider notice is not the app's own.
        await repo.clearPasswordSetAt(tx, challengeId);
        if (background) {
          await this.deps.notifySecurityAlert?.(
            {
              accountId: save.account_id,
              userId: save.user_id,
              template: 'passwordNotSaved',
              dedupeKey: `password_not_saved:${challengeId}`,
              email: false,
            },
            tx,
          );
        }
      }
      await repo.cancelPasswordSaveChecks(tx, challengeId, now);
      await repo.cancelSessionRevocation(tx, challengeId, now);
      return state;
    });
  }

  /**
   * Job `auth.password_save_check` (CR-018 RULE-099, NFR-026; EC-166, EC-168, EC-169): one background check of a
   * pending save. The sealed copy is opened in memory and the same admin update is sent again: `2xx` (or
   * `same_password`) → saved; a definite refusal → not saved; no answer → the next check is queued (every 30 s for
   * 10 minutes after the save started, then every 2 minutes) until the 24-hour deadline (Q-7). A finished save and
   * a missing row are no-ops, so parallel and repeated runs finish it exactly once.
   */
  async checkPasswordSave(challengeId: string): Promise<void> {
    const { db, provider, keyring, clock } = this.deps;
    const save = await repo.findPendingSave(db, challengeId);
    if (!save) return;
    const now = clock.now();
    if (now.getTime() >= save.save_deadline.getTime()) return this.endUnconfirmedSave(save);
    let password: string;
    try {
      const opened = openBlob(keyring, save.pending_password, AuthService.saveAad(save.id, save.user_id));
      password = AuthService.unpadSealed(opened);
      opened.fill(0);
    } catch {
      // The copy cannot be opened (a removed key): it can never be checked, so it ends as Q-7 at once.
      logger.error({ event: 'auth.password_save_copy_unreadable' });
      return this.endUnconfirmedSave(save);
    }
    const { callTimeoutMs = 7_500 } = this.deps.passwordSave ?? {};
    let answer: 'saved' | 'not_saved' | undefined;
    try {
      const outcome = await provider.setPasswordAsAdmin(save.user_id, password, { timeoutMs: callTimeoutMs });
      answer = outcome.ok || outcome.reasons.includes('same_as_current') ? 'saved' : 'not_saved';
    } catch {
      answer = undefined;
    }
    if (answer) {
      const state = await this.finishPasswordSave(save.id, answer, null, true);
      logger.info({ event: 'auth.password_save_checked', state: state ?? 'missing' });
      return;
    }
    const started = save.save_deadline.getTime() - PASSWORD_SAVE_KEEP_MS;
    const step =
      now.getTime() - started < PASSWORD_SAVE_FAST_WINDOW_MS ? PASSWORD_SAVE_FAST_MS : PASSWORD_SAVE_SLOW_MS;
    const next = new Date(Math.min(now.getTime() + step, save.save_deadline.getTime()));
    await repo.enqueuePasswordSaveCheck(
      db,
      { accountId: save.account_id, userId: save.user_id, challengeId: save.id },
      next,
      now,
    );
    logger.warn({ event: 'auth.password_save_still_pending' });
  }

  /**
   * CR-018 Q-7 (owner's answer of 2026-12-16): 24 hours without an answer. The sealed copy is deleted, the save is
   * recorded as not saved, every session of the person ends and an e-mail (and in-app alert) asks them to reset the
   * password with "Forgot password". Exactly once, like every other result.
   */
  private async endUnconfirmedSave(save: repo.PendingSaveRow): Promise<void> {
    const { db, clock } = this.deps;
    await db.transaction(async (tx) => {
      const now = clock.now();
      if (!(await repo.finishPasswordSave(tx, save.id, 'not_saved', now))) return;
      await repo.endEverySession(tx, save.user_id, now);
      await this.deps.notifySecurityAlert?.(
        {
          accountId: save.account_id,
          userId: save.user_id,
          template: 'passwordSaveUnconfirmed',
          dedupeKey: `password_save_unconfirmed:${save.id}`,
          email: true,
        },
        tx,
      );
      await repo.cancelPasswordSaveChecks(tx, save.id, now);
      await repo.cancelSessionRevocation(tx, save.id, now);
    });
    logger.warn({ event: 'auth.password_save_unconfirmed' });
  }

  /** Hourly (EC-169): a pending save whose check chain was lost (a dead job) gets a new check at once. */
  async resumePendingPasswordSaves(accountId: string | null): Promise<number> {
    const { db, clock } = this.deps;
    const saves = await repo.pendingSavesWithoutCheck(db, accountId);
    const now = clock.now();
    for (const save of saves)
      await repo.enqueuePasswordSaveCheck(
        db,
        { accountId, userId: save.user_id, challengeId: save.id },
        now,
        now,
      );
    return saves.length;
  }

  /**
   * API-129 (CR-018 RULE-099): the state of the save behind a `saveToken` — `pending`, `saved` or `not_saved` —
   * and nothing else. Unknown tokens and results older than 10 minutes answer `404` (the same body).
   */
  async passwordSaveStatus(saveToken: string): Promise<{ result: repo.SaveState }> {
    const { db, clock } = this.deps;
    const save = await repo.findSaveByToken(db, sha256Hex(saveToken));
    if (!save) throw new AppError('NOT_FOUND');
    if (save.save_state === 'pending') return { result: 'pending' };
    if (
      !save.save_finished_at ||
      clock.now().getTime() - save.save_finished_at.getTime() > PASSWORD_SAVE_STATUS_MS
    )
      throw new AppError('NOT_FOUND');
    return { result: save.save_state };
  }

  /** `Me.passwordSavePending` (CR-018): a save of this person is still being checked. */
  async passwordSavePending(userId: string): Promise<boolean> {
    return repo.hasPendingPasswordSave(this.deps.db, userId);
  }

  /**
   * Job `auth.revoke_sessions` of CR-017 B3 (EC-124), kept for jobs queued before B3b: CR-018 attempts finish through
   * `finishPasswordSave` (the background check replaces this job), so an attempt with a save state is left alone.
   * A pre-B3b attempt is finished exactly once, as before. Returns false when nothing was done.
   */
  async finishPasswordChange(
    args: {
      challengeId: string;
      accountId: string | null;
      userId: string;
      kind: 'password_changed' | 'password_reset';
    },
    meta: RequestMeta | null,
  ): Promise<boolean> {
    const { db, clock } = this.deps;
    const saveState = await repo.saveStateOf(db, args.challengeId);
    if (saveState !== null && saveState !== undefined) return false;
    return db.transaction(async (tx) => {
      const now = clock.now();
      const step = await repo.completePasswordAttempt(tx, args.challengeId, now);
      if (step === 'done') return false;
      // 'missing': the attempt row is gone (it never is before 30 days, but fail safe): the sessions still end.
      await repo.endEverySession(tx, args.userId, now);
      await this.securityEvent(tx, args.accountId, args.userId, args.kind, meta, {});
      await this.deps.notifySecurityAlert?.(
        {
          accountId: args.accountId,
          userId: args.userId,
          template: args.kind === 'password_changed' ? 'passwordChanged' : 'passwordReset',
          dedupeKey: `${args.kind}:${args.challengeId}`,
          email: true,
        },
        tx,
      );
      await repo.cancelSessionRevocation(tx, args.challengeId, now);
      return true;
    });
  }

  // --- CR-017 B3: forgot password (RULE-095; API-125..API-128) -------------------------------------------------

  /**
   * API-125. The answer never depends on the address: the route answers the same `202` at once and this work runs
   * after the answer (TC-354). Only for the account's verified address (trimmed, case-insensitive), not locked, and
   * within the RULE-090 limits: a reset attempt opens and a `password_reset` code is e-mailed. For any other address
   * nothing is stored or sent. A newer reset ends the older one only once its own code was sent (a refused second
   * request leaves the first code working). Failures are logged without the address or the code.
   */
  requestPasswordReset(email: string): void {
    const task = async () => {
      try {
        await this.performPasswordReset(email);
      } catch (error) {
        const code = error instanceof AppError ? error.code : 'INTERNAL_ERROR';
        logger.warn({ event: 'auth.password_reset_not_sent', code });
      }
    };
    if (this.deps.runAfterResponse) this.deps.runAfterResponse(task);
    else void task();
  }

  private async performPasswordReset(email: string): Promise<void> {
    const { db, keyring, clock } = this.deps;
    const user = await repo.findUserByEmail(db, email.trim());
    if (!user || !(await repo.emailVerified(db, user.id))) return;
    const until = await repo.lockedUntil(db, this.emailHash(user.email));
    if (until && until > clock.now()) return; // EC-135: no code while locked
    const now = clock.now();
    const challengeId = await repo.insertChallenge(db, {
      tokenHash: sha256Hex(randomToken()), // replaced at API-126; this one is never given out
      accountId: user.account_id,
      userId: user.id,
      providerSession: sealToBlob(keyring, NO_PROVIDER_SESSION, `challenge:${user.id}`),
      expiresAt: new Date(now.getTime() + RESET_STEP_MS),
      now,
      purpose: 'password_reset',
    });
    try {
      await this.issueEmailCode(user, 'password_reset', { challengeId });
    } catch (error) {
      await repo.useChallenge(db, challengeId, clock.now());
      throw error;
    }
    await db.query(
      `update ops.auth_challenge set used_at = $3
       where user_id = $1 and purpose = 'password_reset' and used_at is null and id <> $2`,
      [user.id, challengeId, clock.now()],
    );
  }

  /**
   * API-126. Every failure is the same `401 MFA_CODE_INVALID` (unknown address, no open reset, wrong, expired or
   * used code, locked account; never `423`, EC-135). A wrong code for an open reset counts towards RULE-066 (the
   * owner gets the lockout e-mail). Success: the code is used, the reset gets a single-use `resetToken` (10 minutes,
   * at most 30 after API-125) and says whether the app code is needed (EC-136).
   */
  async verifyPasswordReset(
    email: string,
    code: string,
    meta: RequestMeta,
  ): Promise<{ resetToken: string; appCodeRequired: boolean; expiresAt: string }> {
    const { db, clock } = this.deps;
    // SEC-034: the typed address decides the lockout key, and every failure (unknown address, no open reset, wrong
    // code) is counted the same way, so the lockout state that API-002 shows (423) never tells whether an address
    // has an account. `emailHash` trims and lower-cases, as the account's own key.
    const emailHash = this.emailHash(email);
    const lock = await repo.lockedUntil(db, emailHash);
    if (lock && lock > clock.now()) throw new AppError('MFA_CODE_INVALID');
    const user = await repo.findUserByEmail(db, email.trim());
    const reset = user ? await repo.findOpenResetForUser(db, user.id, clock.now()) : undefined;
    const emailCode =
      user && reset
        ? await this.matchEmailCode(user.id, 'password_reset', { challengeId: reset.id }, code)
        : undefined;
    if (!user || !reset || !emailCode) {
      await this.recordFailure(emailHash, meta, user);
      throw new AppError('MFA_CODE_INVALID');
    }
    const token = randomToken();
    const expiresAt = await db.transaction(async (tx) => {
      const now = clock.now();
      if (!(await repo.useEmailCode(tx, emailCode.id, now))) throw new AppError('MFA_CODE_INVALID');
      const until = await repo.acceptResetCode(
        tx,
        reset.id,
        sha256Hex(token),
        now,
        new Date(now.getTime() + RESET_STEP_MS),
      );
      if (!until) throw new AppError('MFA_CODE_INVALID');
      return until;
    });
    return { resetToken: token, appCodeRequired: user.totp_enabled, expiresAt: expiresAt.toISOString() };
  }

  /**
   * API-127 (only when the app is on, otherwise `409`). The current app code is checked at the provider with a
   * short server-side provider session (admin magic link, no e-mail; signed out at once; never returned). A wrong
   * code counts towards RULE-066; an unknown, used or expired `resetToken` and a locked account are `401`.
   */
  async verifyPasswordResetAppCode(
    resetToken: string,
    method: 'totp' | 'backup_code',
    code: string,
    meta: RequestMeta,
  ): Promise<void> {
    const { db, provider, clock } = this.deps;
    const reset = await repo.findResetByToken(db, sha256Hex(resetToken), clock.now());
    if (!reset) throw new AppError('MFA_CODE_INVALID');
    const user = await repo.findUserById(db, reset.user_id);
    if (!user) throw new AppError('MFA_CODE_INVALID');
    if (!user.totp_enabled || reset.totp_verified_at) throw new AppError('CONFLICT');
    const emailHash = this.emailHash(user.email);
    const lock = await repo.lockedUntil(db, emailHash);
    if (lock && lock > clock.now()) throw new AppError('MFA_CODE_INVALID');
    // SEC-033: at most 5 app codes per reset, claimed before the comparison, so parallel requests cannot pass the
    // RULE-066 check above together (the app code is what keeps a mailbox alone from resetting, EC-136).
    if (!(await repo.claimAppCodeEntry(db, reset.id, clock.now()))) throw new AppError('MFA_CODE_INVALID');
    let backupCode: string | undefined;
    let ok = false;
    if (method === 'backup_code') {
      backupCode = await this.matchBackupCode(user.id, code);
      ok = backupCode !== undefined;
    } else {
      const minted = await provider.mintSession(user.email);
      try {
        const factor = verifiedTotp(await provider.listFactors(minted));
        ok = factor !== undefined && (await provider.verifyTotp(minted, factor.id, code));
      } finally {
        await provider.signOut(minted);
      }
    }
    if (!ok) {
      await this.recordFailure(emailHash, meta, user);
      throw new AppError('MFA_CODE_INVALID');
    }
    await db.transaction(async (tx) => {
      if (!(await repo.acceptResetAppCode(tx, reset.id, clock.now()))) throw new AppError('MFA_CODE_INVALID');
      if (backupCode)
        await this.spendBackupCode(tx, { accountId: user.account_id, userId: user.id }, backupCode, meta);
    });
  }

  /**
   * API-128. Needs the accepted reset code and, while the app is on, the accepted app code (`401` otherwise, EC-136,
   * EC-137). `409 PASSWORD_SAVE_PENDING` while an earlier save of this person is pending (CR-018 EC-167). Policy as
   * API-122 (CR-018 RULE-097 with `confirmPassword` compared here too, RULE-098); "not the current one" is checked by
   * trying the new password once at the provider (not a failure; that provider session is signed out at once).
   * `422 PASSWORD_TOO_WEAK` is not counted and the reset stays usable. Then the save with a certain result
   * (`saveNewPassword`, RULE-099): saved → every session ends, activity `password_reset`, alert "Your password was
   * reset" (in-app + e-mail); pending → `202`; not saved → `503 PASSWORD_NOT_SAVED` and the reset stays usable.
   */
  async completePasswordReset(
    resetToken: string,
    newPassword: string,
    confirmPassword: string,
    meta: RequestMeta,
  ): Promise<
    | { result: 'saved'; signedOut: true; warnings?: 'leaked_password_check_unavailable'[] }
    | Extract<PasswordSaveResult, { result: 'pending' }>
  > {
    const { db, provider, clock } = this.deps;
    const reset = await repo.findResetByToken(db, sha256Hex(resetToken), clock.now());
    if (!reset) throw new AppError('MFA_CODE_INVALID');
    const user = await repo.findUserById(db, reset.user_id);
    if (!user) throw new AppError('MFA_CODE_INVALID');
    if (user.totp_enabled && !reset.totp_verified_at) throw new AppError('MFA_CODE_INVALID');
    if (await repo.hasPendingPasswordSave(db, user.id)) throw new AppError('PASSWORD_SAVE_PENDING');

    let sameAsCurrent = false;
    if (meetsPasswordRules(newPassword)) {
      const tried = await provider.signInWithPassword(user.email, newPassword);
      if (tried.ok) {
        sameAsCurrent = tried.userId === user.id;
        await provider.signOut(tried.accessToken);
      }
    }
    const { reasons, checkUnavailable } = await this.policyReasons(newPassword, confirmPassword, {
      sameAsCurrent,
    });
    if (reasons.length > 0) throw AuthService.tooWeak(reasons);

    const saved = await this.saveNewPassword(
      { accountId: user.account_id, userId: user.id, challengeId: reset.id, kind: 'password_reset' },
      {},
      newPassword,
      meta,
    );
    await this.recordSuccess(this.emailHash(user.email), meta);
    if (saved.result === 'pending') return saved;
    return {
      result: 'saved',
      signedOut: true,
      ...(checkUnavailable ? { warnings: ['leaked_password_check_unavailable' as const] } : {}),
    };
  }

  /** Sensitive actions (API-015, API-016, API-019 …) need a fresh re-authentication of this session. */
  async assertRecentReauth(user: LoginUser, token: string | null): Promise<void> {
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
   * accepted: "password changed" raises a security alert (in-app + e-mail) unless the app itself set the password
   * in the last 10 minutes (API-124, API-128 send their own alert; DEV-160); e-mail, phone and identity changes raise
   * one too. MFA factor notifications raise none, except a factor enrolled while the app is off and no set-up is
   * open (SEC-028): the owner's own switch causes the others (Q-12: the switch sends no alert). The payload's token,
   * hash and links are never read or logged.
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
    const now = clock.now();
    const recent = new Date(now.getTime() - OWN_PASSWORD_CHANGE_WINDOW_MS);
    if (actionType === 'password_changed_notification') {
      // DEV-160 (B3): the app's own change (API-124) and reset (API-128) cause this notice; they send their own
      // "password changed" / "password reset" alert, so only a change the app did not ask for raises this one.
      if (!(await repo.appSetPasswordSince(db, user.id, recent))) {
        await alert('passwordChangedOutside', `provider_password_changed:${randomToken()}`, true);
      }
    } else if (actionType === 'mfa_factor_enrolled_notification') {
      // SEC-028 (B3): the owner's own switch always has an `authenticator_on` set-up open (or just used) when the
      // factor is enrolled and verified; a factor enrolled while the app is off and no set-up is open was added
      // directly at the provider (EC-118, a bypass sign). The switch itself stays silent (Q-12).
      if (!user.totp_enabled && !(await repo.hasOpenAuthenticatorSetup(db, user.id, recent))) {
        await alert('authenticatorAddedOutside', `provider_factor_enrolled:${randomToken()}`, true);
      }
    } else if (!actionType.startsWith('mfa_factor_')) {
      await alert('providerAccountChanged', `provider_account_changed:${randomToken()}`, true);
    }
    return 'accepted';
  }

  /** Nightly retention (P, CR-017): e-mailed code rows are deleted 24 hours after they expired. */
  async purgeExpiredEmailCodes(accountId: string | null): Promise<number> {
    const before = new Date(this.deps.clock.now().getTime() - 24 * 3_600_000);
    return repo.purgeExpiredEmailCodes(this.deps.db, accountId, before);
  }

  /**
   * A security event of the login: in the activity log of the account it is in, or in the login's own list when it has
   * no account (CR-020 C2b).
   */
  private async securityEvent(
    db: Db,
    accountId: string | null,
    userId: string,
    event: Extract<ActivityEvent, repo.LoginEvent>,
    meta: RequestMeta | null,
    metadata: ActivityMetadata,
  ): Promise<void> {
    if (accountId) return this.activity(db, accountId, event, meta, metadata);
    await repo.insertLoginActivity(db, {
      userId,
      event,
      accountId: null,
      meta: meta ?? { ipHash: null, userAgent: null },
      now: this.deps.clock.now(),
    });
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
