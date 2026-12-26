import { randomUUID } from 'node:crypto';

import { open, seal, type Keyring } from '@/lib/crypto/envelope';
import { randomToken, sha256Hex } from '@/lib/crypto/hash';
import type { Db, GlobalDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import type { PasswordReason } from '@/lib/password-policy';
import { consumeToken, enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import type { Clock } from '@/lib/time/clock';
import {
  EMAIL_CODE_HOURLY_MAX,
  EMAIL_CODE_RESEND_MS,
  EMAIL_CODE_TTL_MS,
  maskEmail,
  newEmailCode,
  sameCodeHash,
} from '@/modules/auth';

import { BACKUP_CODE_COUNT, BACKUP_CODE_LOW, newBackupCodes, normaliseBackupCode } from '@/lib/backup-codes';
import { keyedHash, keyedHashes } from '@/lib/crypto/keyed-hash';
import { hashPassword, needsRehash, verifyPassword, type StoredPassword } from './password-hash';
import * as repo from './repo';
import type { StaffPasswordReset } from './schemas';
import { matchingStep, newTotpSecret, otpauthUri } from './totp';
import type {
  BackupCodeSet,
  StaffAlert,
  StaffCodeMethod,
  PlatformOwnerAction,
  StaffPermission,
  StaffRequestMeta,
  StaffUser,
} from './types';

/** RULE-066 numbers on the staff counter (ADR-042 §4). */
export const STAFF_LOCKOUT_THRESHOLD = 5;
const LOCKOUT_WINDOW_SECONDS = 15 * 60;
const LOCKOUT_MS = 15 * 60 * 1000;
/** ADR-038 §3. */
export const STAFF_IDLE_MS = 30 * 60 * 1000;
export const STAFF_SESSION_MS = 2 * 60 * 60 * 1000;
export const STAFF_ENROLMENT_SESSION_MS = 30 * 60 * 1000;
const CHALLENGE_MS = 10 * 60 * 1000;
const REAUTH_MS = 5 * 60 * 1000;
/** ADR-038 §3a (P): the set-up attempt after the link, and an app that waits for its first code. */
const SETUP_ATTEMPT_MS = 15 * 60 * 1000;
const PENDING_APP_MS = 15 * 60 * 1000;
/** API-224. */
const RESET_MS = 15 * 60 * 1000;
/** SEC-080: every answer about an e-mail and password takes at least this long. */
export const STAFF_SIGN_IN_MIN_MS = 800;
/** Avoid a write on every request. */
const TOUCH_INTERVAL_MS = 30 * 1000;
export const STAFF_TOTP_ISSUER = 'MoaazTech Squad Admin';

export interface StaffSetupMail {
  to: string;
  code: string;
  expiresAt: Date;
  locale: StaffRequestMeta['locale'];
  idempotencyKey: string;
}

export interface StaffAuthDeps {
  db: GlobalDb;
  keyring: Keyring;
  clock: Clock;
  sleep: (ms: number) => Promise<void>;
  /** RULE-115: owner powers need the role and this id. */
  platformOwnerStaffId: string | undefined;
  /** RULE-097 and RULE-098 with the known-leaked list, shared with the customer passwords. */
  passwordReasons: (password: string) => Promise<PasswordReason[]>;
  /** False when the code could not be handed to the mail provider. */
  sendSetupCode: (mail: StaffSetupMail) => Promise<boolean>;
  /** After the answer, so its time says nothing about the address (SEC-080). */
  sendResetCode: (mail: StaffSetupMail) => void;
  /** After the answer; a failure is logged, never shown. */
  sendAlert: (to: string, alert: StaffAlert, meta: StaffRequestMeta) => void;
}

export interface NewStaffSession {
  token: string;
  user: StaffUser;
  backupCodes?: BackupCodeSet;
}

/** The answer of API-214. */
export interface StaffSetupChallenge {
  setupChallengeToken: string;
  emailHint: string;
  codeExpiresAt: string;
  resendAvailableAt: string;
  expiresAt: string;
}

const after = (now: Date, ms: number) => new Date(now.getTime() + ms);

/**
 * CR-020 C3 (ADR-038 §3, §3a; ADR-042; RULE-134, RULE-136, RULE-137): the sign-in of the people who run the platform.
 * A staff identity has its own password, authenticator app and backup codes. Nothing here reads a customer login or
 * calls the identity provider of the customers.
 */
export class StaffAuthService {
  constructor(private readonly deps: StaffAuthDeps) {}

  // --- Sign-in (API-198, API-199) ------------------------------------------------------------------------------

  /** Password step. The same answer after the same time for an unknown address, a removed person and a wrong password. */
  async signIn(email: string, password: string, meta: StaffRequestMeta) {
    return this.constantTime(async () => {
      const { db, clock } = this.deps;
      const address = email.trim().toLowerCase();
      const attempt = await this.countAttempt(address);
      const staff = await repo.activeStaff(db, { email: address });
      const right = await this.checkPassword(password, staff);
      if (!staff || !right) {
        await this.attemptFailed(address, attempt, staff !== undefined, meta);
        throw new AppError('INVALID_CREDENTIALS');
      }
      await repo.takeBackTry(db, this.lockoutKey(address));
      if (!staff.app_enrolled_at) throw new AppError('AUTHENTICATOR_APP_REQUIRED');
      const now = clock.now();
      const challengeToken = randomToken();
      const expiresAt = after(now, CHALLENGE_MS);
      await repo.createChallenge(db, staff.id, sha256Hex(challengeToken), now, expiresAt);
      return {
        challengeToken,
        mfaEnrollmentRequired: false as const,
        expiresAt: expiresAt.toISOString(),
        methods: ['totp' as const],
        emailCodeSent: false as const,
      };
    });
  }

  /** App code or backup code. A wrong one leaves the challenge open; the lockout ends the guessing. */
  async verifySignIn(
    challengeToken: string,
    method: StaffCodeMethod,
    code: string,
    meta: StaffRequestMeta,
  ): Promise<NewStaffSession> {
    const { db, clock } = this.deps;
    const now = clock.now();
    const challenge = await repo.openChallenge(db, sha256Hex(challengeToken), now);
    const staff = challenge && (await repo.activeStaff(db, { id: challenge.staff_id }));
    if (!challenge || !staff?.app_enrolled_at) throw new AppError('MFA_CODE_INVALID');
    const attempt = await this.countAttempt(staff.email_norm);
    const session = await db.transaction(async (tx) => {
      if (!(await this.useCode(tx, staff.id, method, code, now))) return null;
      if (!(await repo.useChallenge(tx, challenge.id, now))) throw new AppError('MFA_CODE_INVALID');
      await repo.clearTries(tx, this.lockoutKey(staff.email_norm));
      const actor = { id: staff.id, role: staff.role };
      const after = { method };
      await repo.audit(tx, now, { action: 'staff.sign_in', actor, after, requestId: meta.requestId });
      if (method === 'backup_code')
        await repo.audit(tx, now, { action: 'staff.backup_code_used', actor, requestId: meta.requestId });
      return this.createSession(tx, staff, meta, now, { withBackupCode: method === 'backup_code' });
    });
    if (!session) {
      await this.attemptFailed(staff.email_norm, attempt, true, meta);
      throw new AppError('MFA_CODE_INVALID');
    }
    if (method === 'backup_code') this.deps.sendAlert(staff.email_norm, 'backupCodeUsed', meta);
    return session;
  }

  // --- Session (ADR-038 §3) ---------------------------------------------------------------------------------------

  /** The staff member is read again on every request; `background` requests do not keep the session alive. */
  async authenticate(token: string | undefined, options: { background?: boolean } = {}): Promise<StaffUser> {
    if (!token) throw new AppError('UNAUTHENTICATED');
    const { db, clock } = this.deps;
    const row = await repo.sessionByToken(db, sha256Hex(token));
    const now = clock.now();
    if (!row || row.expires_at.getTime() <= now.getTime()) throw new AppError('UNAUTHENTICATED');
    const idle = now.getTime() - row.last_activity_at.getTime();
    if (idle >= STAFF_IDLE_MS) {
      await repo.revokeSession(db, row.session_id, now);
      throw new AppError('SESSION_IDLE_TIMEOUT');
    }
    if (!options.background && idle >= TOUCH_INTERVAL_MS) await repo.touchSession(db, row.session_id, now);
    return this.toUser(row, {
      sessionId: row.session_id,
      enrolmentOnly: row.enrolment_only,
      withBackupCode: row.with_backup_code,
      expiresAt: row.expires_at,
    });
  }

  async signOut(user: StaffUser): Promise<void> {
    await repo.revokeSession(this.deps.db, user.sessionId, this.deps.clock.now());
  }

  /** RULE-117: a request the person has no permission for is written down too. */
  async recordRefusal(
    user: StaffUser,
    permission: StaffPermission | PlatformOwnerAction,
    requestId: string,
  ): Promise<void> {
    await repo.audit(this.deps.db, this.deps.clock.now(), {
      action: 'permission.refused',
      outcome: 'refused',
      actor: { id: user.staffId, role: user.role },
      after: { permission },
      requestId,
    });
  }

  // --- Password and code again (API-201) -----------------------------------------------------------------------------

  async reauthenticate(
    user: StaffUser,
    password: string,
    method: StaffCodeMethod,
    code: string,
    meta: StaffRequestMeta,
  ): Promise<{ reauthToken: string; expiresAt: string }> {
    const { db, clock } = this.deps;
    const attempt = await this.countAttempt(user.email);
    const staff = await repo.activeStaff(db, { id: user.staffId });
    const right = await this.checkPassword(password, staff);
    const now = clock.now();
    const token = randomToken();
    const expiresAt = after(now, REAUTH_MS);
    const done =
      right &&
      (await db.transaction(async (tx) => {
        if (!(await this.useCode(tx, user.staffId, method, code, now))) return false;
        await repo.setReauth(tx, user.sessionId, sha256Hex(token), expiresAt);
        await repo.clearTries(tx, this.lockoutKey(user.email));
        if (method === 'backup_code')
          await repo.audit(tx, now, {
            action: 'staff.backup_code_used',
            actor: { id: user.staffId, role: user.role },
            requestId: meta.requestId,
          });
        return true;
      }));
    if (!done) {
      await this.attemptFailed(user.email, attempt, true, meta);
      throw new AppError('INVALID_CREDENTIALS');
    }
    if (method === 'backup_code') this.deps.sendAlert(user.email, 'backupCodeUsed', meta);
    return { reauthToken: token, expiresAt: expiresAt.toISOString() };
  }

  async assertRecentReauth(user: StaffUser, token: string | null): Promise<void> {
    const { db, clock } = this.deps;
    if (!token || !(await repo.hasReauth(db, user.sessionId, sha256Hex(token), clock.now())))
      throw new AppError('REAUTH_REQUIRED');
  }

  // --- First set-up from a one-time link (API-214, API-200, API-215) ----------------------------------------------------

  /** For the page: does the link still work? Opening the page never uses it up. */
  async linkWorks(setupToken: string): Promise<boolean> {
    return (await repo.openLink(this.deps.db, sha256Hex(setupToken), this.deps.clock.now())) !== undefined;
  }

  async startSetup(
    input: { setupToken: string; newPassword: string; confirmPassword: string },
    meta: StaffRequestMeta,
  ): Promise<StaffSetupChallenge> {
    const { db, clock, keyring } = this.deps;
    const linkHash = sha256Hex(input.setupToken);
    await enforceRateLimit(db, `staff-setup:${linkHash}`, RATE_LIMITS.staffSetupLink, clock);
    if (!(await repo.openLink(db, linkHash, clock.now()))) throw new AppError('INVITATION_INVALID');
    const reasons = await this.deps.passwordReasons(input.newPassword);
    if (input.confirmPassword !== input.newPassword) reasons.push('confirm_mismatch');
    if (reasons.length > 0) throw new AppError('PASSWORD_TOO_WEAK', { extensions: { reasons } });

    const now = clock.now();
    const attemptToken = randomToken();
    const attemptTokenHash = sha256Hex(attemptToken);
    const code = newEmailCode();
    const codeExpiresAt = after(now, EMAIL_CODE_TTL_MS);
    const attemptExpiresAt = after(now, SETUP_ATTEMPT_MS);
    const link = await repo.consumeLink(db, linkHash, now, {
      attemptTokenHash,
      attemptExpiresAt,
      newPasswordHmac: this.passwordMac(attemptToken, input.newPassword),
      codeHash: keyedHash(keyring, 'staff_setup_code', `${attemptTokenHash}:${code}`),
      codeExpiresAt,
    });
    if (!link) throw new AppError('INVITATION_INVALID');
    if (!(await this.sendCode(link, code, codeExpiresAt, meta))) {
      await repo.releaseLink(db, link.id);
      throw new AppError('EMAIL_CODE_NOT_SENT');
    }
    return {
      setupChallengeToken: attemptToken,
      emailHint: maskEmail(link.email_norm),
      codeExpiresAt: codeExpiresAt.toISOString(),
      resendAvailableAt: after(now, EMAIL_CODE_RESEND_MS).toISOString(),
      expiresAt: attemptExpiresAt.toISOString(),
    };
  }

  /** The same answer when the limits apply: no new code, and when the next one is possible. */
  async resendSetupCode(attemptToken: string, meta: StaffRequestMeta) {
    const { db, clock, keyring } = this.deps;
    const now = clock.now();
    const attemptTokenHash = sha256Hex(attemptToken);
    const attempt = await repo.openAttempt(db, attemptTokenHash, now);
    if (!attempt) throw new AppError('UNAUTHENTICATED');
    const code = newEmailCode();
    let sentAt = attempt.code_sent_at;
    let expiresAt = attempt.code_expires_at;
    const nextCode = after(now, EMAIL_CODE_TTL_MS);
    const hash = keyedHash(keyring, 'staff_setup_code', `${attemptTokenHash}:${code}`);
    if (await repo.replaceCode(db, attempt.id, hash, now, nextCode)) {
      sentAt = now;
      expiresAt = nextCode;
      if (!(await this.sendCode(attempt, code, expiresAt, meta))) throw new AppError('EMAIL_CODE_NOT_SENT');
    }
    return {
      sentTo: maskEmail(attempt.email_norm),
      expiresAt: expiresAt.toISOString(),
      resendAvailableAt: after(sentAt, EMAIL_CODE_RESEND_MS).toISOString(),
    };
  }

  /** The e-mailed code and the password again: the password is saved and a session for the app set-up starts. */
  async finishSetup(
    input: { setupChallengeToken: string; code: string; newPassword: string },
    meta: StaffRequestMeta,
  ): Promise<NewStaffSession> {
    const { db, clock, keyring } = this.deps;
    const attemptTokenHash = sha256Hex(input.setupChallengeToken);
    const attempt = await repo.tryCode(db, attemptTokenHash, clock.now());
    const typed = keyedHash(keyring, 'staff_setup_code', `${attemptTokenHash}:${input.code}`);
    // The comparison also runs for an unknown attempt, so both answers take the same steps.
    const matches = sameCodeHash(attempt?.code_hash ?? '0'.repeat(64), typed);
    if (!attempt || !matches || !attempt.code_valid) throw new AppError('MFA_CODE_INVALID');
    const mac = this.passwordMac(input.setupChallengeToken, input.newPassword);
    if (!sameCodeHash(attempt.new_password_hmac, mac)) throw new AppError('CONFLICT');
    const password = await hashPassword(keyring, input.newPassword);
    const now = clock.now();
    return db.transaction(async (tx) => {
      if (!(await repo.completeAttempt(tx, attempt.id, now))) throw new AppError('MFA_CODE_INVALID');
      const staffId =
        attempt.purpose === 'invitation' && attempt.role
          ? await repo.createStaff(tx, attempt.email_norm, attempt.role, attempt.permissions ?? [])
          : (attempt.staff_id ?? undefined);
      const staff = staffId && (await repo.lockStaff(tx, staffId));
      if (!staff) throw new AppError('INVITATION_INVALID');
      await repo.savePassword(tx, staff.id, password.hash, password.pepperVersion, now);
      await repo.setAppEnrolled(tx, staff.id, null);
      await repo.deleteFactors(tx, staff.id);
      await repo.deleteBackupCodes(tx, staff.id);
      await repo.revokeStaffSessions(tx, staff.id, now);
      await repo.clearTries(tx, this.lockoutKey(staff.email_norm));
      await repo.audit(tx, now, {
        action: 'staff.setup_done',
        actor: { id: staff.id, role: staff.role },
        requestId: meta.requestId,
      });
      return this.createSession(tx, staff, meta, now, { enrolmentOnly: true });
    });
  }

  // --- Authenticator app (API-216, API-217) and backup codes (API-221, API-222) --------------------------------------------

  /** Always a new secret. A person who is signed in normally replaces the app and proves password and code first. */
  async startApp(user: StaffUser, reauthToken: string | null) {
    const { db, clock, keyring } = this.deps;
    if (!user.enrolmentOnly) await this.assertRecentReauth(user, reauthToken);
    const factorId = randomUUID();
    const secret = newTotpSecret();
    try {
      const sealed = seal(keyring, secret, this.appAad(user.staffId, factorId));
      await db.transaction(async (tx) => {
        const staff = await repo.lockStaff(tx, user.staffId);
        if (!staff || (user.enrolmentOnly && staff.app_enrolled_at)) throw new AppError('CONFLICT');
        await repo.startFactor(tx, user.staffId, factorId, sealed, clock.now());
      });
      // `challengeToken` is required by the shared schema; the staff flow names the factor instead (ADR-042 §3).
      return {
        challengeToken: factorId,
        factorId,
        otpauthUri: otpauthUri(STAFF_TOTP_ISSUER, user.email, secret),
      };
    } finally {
      secret.fill(0);
    }
  }

  /** The first code of the new app. Returns a new session after the first set-up; a replacement keeps the session. */
  async confirmApp(
    user: StaffUser,
    factorId: string,
    code: string,
    reauthToken: string | null,
    meta: StaffRequestMeta,
  ): Promise<{ session?: NewStaffSession; backupCodes: BackupCodeSet }> {
    const { db, clock } = this.deps;
    if (!user.enrolmentOnly) await this.assertRecentReauth(user, reauthToken);
    const now = clock.now();
    const factor = await repo.tryPendingFactor(db, user.staffId, factorId, after(now, -PENDING_APP_MS));
    if (!factor) throw new AppError('CONFLICT');
    const step = this.stepOfCode(user.staffId, factor, code, now);
    if (step === null) throw new AppError('MFA_CODE_INVALID');
    const actor = { id: user.staffId, role: user.role };
    const { requestId } = meta;
    const result = await db.transaction(async (tx) => {
      const staff = await repo.lockStaff(tx, user.staffId);
      if (!staff || (user.enrolmentOnly && staff.app_enrolled_at)) throw new AppError('CONFLICT');
      if (!(await repo.confirmFactor(tx, staff.id, factorId, step, now))) throw new AppError('CONFLICT');
      await repo.setAppEnrolled(tx, staff.id, now);
      await repo.revokeStaffSessions(tx, staff.id, now, user.enrolmentOnly ? undefined : user.sessionId);
      const action = user.enrolmentOnly ? 'staff.app_enrolled' : 'staff.app_replaced';
      await repo.audit(tx, now, { action, actor, requestId });
      const backupCodes = await this.createBackupCodes(tx, staff.id, now);
      const reason = { reason: user.enrolmentOnly ? 'enrolled' : 'replaced' };
      await repo.audit(tx, now, { action: 'staff.backup_codes_created', actor, after: reason, requestId });
      const session = user.enrolmentOnly ? await this.createSession(tx, staff, meta, now, {}) : undefined;
      return { session, backupCodes };
    });
    if (!user.enrolmentOnly) this.deps.sendAlert(user.email, 'appReplaced', meta);
    return result;
  }

  /** API-223: the other places where the person is signed in end; this one goes on. */
  async changePassword(
    user: StaffUser,
    input: { newPassword: string; confirmPassword: string },
    reauthToken: string | null,
    meta: StaffRequestMeta,
  ): Promise<void> {
    await this.assertRecentReauth(user, reauthToken);
    const { db, clock, keyring } = this.deps;
    const reasons = await this.deps.passwordReasons(input.newPassword);
    if (input.confirmPassword !== input.newPassword) reasons.push('confirm_mismatch');
    const staff = await repo.activeStaff(db, { id: user.staffId });
    if (!staff) throw new AppError('UNAUTHENTICATED');
    const current = { hash: staff.password_hash, pepperVersion: staff.pepper_version };
    if (await verifyPassword(keyring, input.newPassword, current)) reasons.push('same_as_current');
    if (reasons.length > 0) throw new AppError('PASSWORD_TOO_WEAK', { extensions: { reasons } });
    const { hash, pepperVersion } = await hashPassword(keyring, input.newPassword);
    const now = clock.now();
    await db.transaction(async (tx) => {
      if (!(await repo.lockStaff(tx, user.staffId))) throw new AppError('UNAUTHENTICATED');
      await repo.savePassword(tx, user.staffId, hash, pepperVersion, now);
      await repo.revokeStaffSessions(tx, user.staffId, now, user.sessionId);
      await repo.audit(tx, now, {
        action: 'staff.password_changed',
        actor: { id: user.staffId, role: user.role },
        requestId: meta.requestId,
      });
    });
    this.deps.sendAlert(user.email, 'passwordChanged', meta);
  }

  // --- Forgotten password (API-224, API-225) ----------------------------------------------------------------------------

  /**
   * The same answer after the same time for every address (SEC-080). A code goes only to an active staff member with an app
   * and without a lock. Inside the limits of RULE-090 no second code is sent: the earlier one then belongs to the new token.
   */
  async startPasswordReset(email: string, meta: StaffRequestMeta) {
    return this.constantTime(async () => {
      const { db, clock, keyring } = this.deps;
      const now = clock.now();
      const token = randomToken();
      const expiresAt = after(now, RESET_MS);
      const staff = await repo.activeStaff(db, { email: email.trim().toLowerCase() });
      if (staff?.app_enrolled_at && !(await repo.isLocked(db, this.lockoutKey(staff.email_norm), now))) {
        const code = newEmailCode();
        const id = randomUUID();
        const created = await db.transaction(async (tx) => {
          if (!(await repo.lockStaff(tx, staff.id))) return false;
          const sent = await repo.resetsSent(tx, staff.id, now);
          const tokenHash = sha256Hex(token);
          if (sent.last_minute > 0 || sent.last_hour >= EMAIL_CODE_HOURLY_MAX) {
            await repo.moveReset(tx, staff.id, tokenHash);
            return false;
          }
          const codeHash = keyedHash(keyring, 'staff_reset_code', `${id}:${code}`);
          await repo.createReset(tx, { id, staffId: staff.id, tokenHash, codeHash, now, expiresAt });
          return true;
        });
        if (created)
          this.deps.sendResetCode({
            to: staff.email_norm,
            code,
            expiresAt,
            locale: meta.locale,
            idempotencyKey: id,
          });
      }
      return {
        resetChallengeToken: token,
        resendAvailableAt: after(now, EMAIL_CODE_RESEND_MS).toISOString(),
        expiresAt: expiresAt.toISOString(),
      };
    });
  }

  /**
   * The e-mailed code AND the app code or a backup code, so a mailbox alone never resets a password (D-R2). Every failure is
   * the same `401`, also while the address is locked. No session starts: the person signs in with the new password.
   */
  async completePasswordReset(input: StaffPasswordReset, meta: StaffRequestMeta): Promise<void> {
    const reasons = await this.deps.passwordReasons(input.newPassword);
    if (input.confirmPassword !== input.newPassword) reasons.push('confirm_mismatch');
    if (reasons.length > 0) throw new AppError('PASSWORD_TOO_WEAK', { extensions: { reasons } });
    const email = await this.constantTime(() => this.finishReset(input, meta));
    this.deps.sendAlert(email, 'passwordReset', meta);
    if (input.method === 'backup_code') this.deps.sendAlert(email, 'backupCodeUsed', meta);
  }

  private async finishReset(
    input: Omit<StaffPasswordReset, 'confirmPassword'>,
    meta: StaffRequestMeta,
  ): Promise<string> {
    const { db, clock, keyring } = this.deps;
    const now = clock.now();
    const reset = await repo.tryReset(db, sha256Hex(input.resetChallengeToken), now);
    const staff = reset && (await repo.activeStaff(db, { id: reset.staff_id }));
    if (!reset || !staff?.app_enrolled_at) throw new AppError('MFA_CODE_INVALID');
    const attempt = await this.countAttempt(staff.email_norm).catch(() => null);
    if (attempt === null) throw new AppError('MFA_CODE_INVALID');
    const typed = keyedHash(keyring, 'staff_reset_code', `${reset.id}:${input.emailCode}`);
    const current = { hash: staff.password_hash, pepperVersion: staff.pepper_version };
    const unchanged = await verifyPassword(keyring, input.newPassword, current);
    const password = await hashPassword(keyring, input.newPassword);
    const done = await db.transaction(async (tx) => {
      if (!sameCodeHash(reset.code_hash, typed) || !(await repo.lockStaff(tx, staff.id))) return false;
      if (!(await this.useCode(tx, staff.id, input.method, input.code, now))) return false;
      // Said only to somebody with both codes. The transaction ends here, so the app code or backup code is not used up.
      if (unchanged)
        throw new AppError('PASSWORD_TOO_WEAK', { extensions: { reasons: ['same_as_current'] } });
      if (!(await repo.useReset(tx, reset.id, now))) return false;
      await repo.savePassword(tx, staff.id, password.hash, password.pepperVersion, now);
      await repo.revokeStaffSessions(tx, staff.id, now);
      await repo.clearTries(tx, this.lockoutKey(staff.email_norm));
      const entry = { actor: { id: staff.id, role: staff.role }, requestId: meta.requestId };
      await repo.audit(tx, now, { ...entry, action: 'staff.password_reset' });
      if (input.method === 'backup_code')
        await repo.audit(tx, now, { ...entry, action: 'staff.backup_code_used' });
      return true;
    });
    if (done) return staff.email_norm;
    await this.attemptFailed(staff.email_norm, attempt, true, meta);
    throw new AppError('MFA_CODE_INVALID');
  }

  async backupCodeStatus(user: StaffUser) {
    const { remaining, created_at } = await repo.backupCodeStatus(this.deps.db, user.staffId);
    return {
      authenticatorAppEnabled: true,
      remaining,
      total: BACKUP_CODE_COUNT,
      createdAt: created_at?.toISOString() ?? null,
      lowWarning: remaining <= BACKUP_CODE_LOW,
    };
  }

  async newBackupCodes(
    user: StaffUser,
    reauthToken: string | null,
    meta: StaffRequestMeta,
  ): Promise<BackupCodeSet> {
    await this.assertRecentReauth(user, reauthToken);
    const now = this.deps.clock.now();
    const codes = await this.deps.db.transaction(async (tx) => {
      const staff = await repo.lockStaff(tx, user.staffId);
      if (!staff?.app_enrolled_at) throw new AppError('CONFLICT');
      const set = await this.createBackupCodes(tx, staff.id, now);
      await repo.audit(tx, now, {
        action: 'staff.backup_codes_created',
        actor: { id: staff.id, role: staff.role },
        after: { reason: 'regenerated' },
        requestId: meta.requestId,
      });
      return set;
    });
    this.deps.sendAlert(user.email, 'backupCodesCreated', meta);
    return codes;
  }

  // --- Helpers ----------------------------------------------------------------------------------------------------------------

  private async constantTime<T>(work: () => Promise<T>): Promise<T> {
    const started = performance.now();
    try {
      return await work();
    } finally {
      await this.deps.sleep(Math.max(0, STAFF_SIGN_IN_MIN_MS - (performance.now() - started)));
    }
  }

  private lockoutKey(email: string): string {
    return keyedHash(this.deps.keyring, 'staff_lockout', email);
  }

  /** Counted before the check, so parallel guesses cannot pass the limit (ADR-042 §4). */
  private async countAttempt(email: string): Promise<number> {
    const { db, clock } = this.deps;
    const now = clock.now();
    const count = await repo.countTry(db, this.lockoutKey(email), now, LOCKOUT_WINDOW_SECONDS);
    if (count === null || count > STAFF_LOCKOUT_THRESHOLD)
      throw new AppError('AUTH_LOCKED', { retryAfterSeconds: LOCKOUT_MS / 1000 });
    return count;
  }

  private async attemptFailed(
    email: string,
    attempt: number,
    isStaff: boolean,
    meta: StaffRequestMeta,
  ): Promise<void> {
    if (attempt < STAFF_LOCKOUT_THRESHOLD) return;
    const { db, clock } = this.deps;
    const locked = await repo.lock(db, this.lockoutKey(email), after(clock.now(), LOCKOUT_MS));
    if (!locked) return;
    logger.warn({ event: 'staff.locked' });
    if (isStaff) this.deps.sendAlert(email, 'locked', meta);
  }

  private dummy: Promise<StoredPassword> | undefined;

  /** Always one hash of the same cost, also for an address that is not staff. */
  private async checkPassword(password: string, staff: repo.StaffWithPassword | undefined): Promise<boolean> {
    const { db, keyring } = this.deps;
    if (!staff) {
      this.dummy ??= hashPassword(keyring, randomToken());
      await verifyPassword(keyring, password, await this.dummy);
      return false;
    }
    const stored = { hash: staff.password_hash, pepperVersion: staff.pepper_version };
    if (!(await verifyPassword(keyring, password, stored))) return false;
    if (needsRehash(keyring, stored)) {
      const { hash, pepperVersion } = await hashPassword(keyring, password);
      await repo.replaceHash(db, staff.id, stored.hash, hash, pepperVersion);
    }
    return true;
  }

  private appAad(staffId: string, factorId: string): string {
    return `staff-totp:${staffId}:${factorId}`;
  }

  private stepOfCode(staffId: string, factor: repo.FactorRow, code: string, now: Date): number | null {
    const secret = open(this.deps.keyring, factor.sealed, this.appAad(staffId, factor.id));
    try {
      return matchingStep(secret, code, now);
    } finally {
      secret.fill(0);
    }
  }

  /** Each app code and each backup code works once (the database decides, also for two requests at a time). */
  private async useCode(
    tx: Db,
    staffId: string,
    method: StaffCodeMethod,
    code: string,
    now: Date,
  ): Promise<boolean> {
    if (method === 'backup_code') {
      const normal = normaliseBackupCode(code);
      if (!normal) return false;
      const hashes = keyedHashes(this.deps.keyring, 'staff_backup_code', `${staffId}:${normal}`);
      return repo.useBackupCode(tx, staffId, hashes, now);
    }
    const factor = await repo.verifiedFactor(tx, staffId);
    const step = factor ? this.stepOfCode(staffId, factor, code, now) : null;
    return factor !== undefined && step !== null && repo.useStep(tx, factor.id, step);
  }

  private async createBackupCodes(tx: Db, staffId: string, now: Date): Promise<BackupCodeSet> {
    const codes = newBackupCodes();
    const hashes = codes.map((code) =>
      keyedHash(this.deps.keyring, 'staff_backup_code', `${staffId}:${code.replace('-', '')}`),
    );
    await repo.replaceBackupCodes(tx, staffId, randomUUID(), hashes, now);
    return { codes, createdAt: now.toISOString() };
  }

  private passwordMac(attemptToken: string, password: string): string {
    return keyedHash(this.deps.keyring, 'staff_new_password', `${attemptToken}\u0000${password}`);
  }

  private async sendCode(
    link: repo.SetupLinkRow,
    code: string,
    expiresAt: Date,
    meta: StaffRequestMeta,
  ): Promise<boolean> {
    const { db, clock, keyring } = this.deps;
    const bucket = `staff-setup-mail:${keyedHash(keyring, 'staff_lockout', link.email_norm)}`;
    const rule = { limit: EMAIL_CODE_HOURLY_MAX, windowSeconds: 3600 };
    if (!(await consumeToken(db, bucket, rule, clock)).allowed) return false;
    const to = link.email_norm;
    return this.deps.sendSetupCode({
      to,
      code,
      expiresAt,
      locale: meta.locale,
      idempotencyKey: randomUUID(),
    });
  }

  private async createSession(
    tx: Db,
    staff: repo.StaffRow,
    meta: StaffRequestMeta,
    now: Date,
    kind: { enrolmentOnly?: boolean; withBackupCode?: boolean },
  ): Promise<NewStaffSession> {
    const { enrolmentOnly = false, withBackupCode = false } = kind;
    const token = randomToken();
    const expiresAt = after(now, enrolmentOnly ? STAFF_ENROLMENT_SESSION_MS : STAFF_SESSION_MS);
    const sessionId = await repo.createSession(tx, {
      staffId: staff.id,
      tokenHash: sha256Hex(token),
      enrolmentOnly,
      withBackupCode,
      now,
      expiresAt,
      ipHash: meta.ipHash,
      userAgent: meta.userAgent,
    });
    return { token, user: this.toUser(staff, { sessionId, enrolmentOnly, withBackupCode, expiresAt }) };
  }

  private toUser(
    staff: repo.StaffRow,
    session: { sessionId: string; enrolmentOnly: boolean; withBackupCode: boolean; expiresAt: Date },
  ): StaffUser {
    return {
      sessionId: session.sessionId,
      staffId: staff.id,
      email: staff.email_norm,
      role: staff.role,
      permissions: staff.permissions,
      isPlatformOwner: staff.role === 'platform_owner' && staff.id === this.deps.platformOwnerStaffId,
      enrolmentOnly: session.enrolmentOnly,
      signedInWithBackupCode: session.withBackupCode,
      expiresAt: session.expiresAt,
    };
  }
}

/** `StaffSession` of API-199, API-203, API-215 and API-217. */
export function staffSessionBody(user: StaffUser, backupCodes?: BackupCodeSet) {
  return {
    staffId: user.staffId,
    email: user.email,
    displayName: null,
    role: user.role,
    permissions: user.permissions,
    idleTimeoutSeconds: STAFF_IDLE_MS / 1000,
    expiresAt: user.expiresAt.toISOString(),
    enrolmentOnly: user.enrolmentOnly,
    signedInWithBackupCode: user.signedInWithBackupCode,
    ...(backupCodes ? { backupCodes } : {}),
  };
}
