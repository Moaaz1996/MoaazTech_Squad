import { openBlob, sealToBlob, type Keyring } from '@/lib/crypto/envelope';
import { randomToken, saltedHash, sha256Hex } from '@/lib/crypto/hash';
import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { Clock } from '@/lib/time/clock';

import { verifiedTotp, type AuthProvider } from './auth-provider';
import { generateRecoveryCodes, matchRecoveryCode, RECOVERY_CODE_PATTERN } from './recovery-codes';
import * as repo from './repo';
import type { ActivityEvent, ActivityMetadata, RequestMeta, SessionUser } from './types';

/** RULE-066 */
export const LOCKOUT_THRESHOLD = 5;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;
/** API-003: the challenge token is valid 5 minutes. */
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
/** API-007: re-authentication is valid 5 minutes. */
export const REAUTH_TTL_MS = 5 * 60 * 1000;
/** Avoid a write on every request: last activity is refreshed at most every 30 s. */
const TOUCH_INTERVAL_MS = 30 * 1000;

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
   * (default 12); the owner signs in again with password and second factor. Answered `401 UNAUTHENTICATED`.
   */
  maxSessionHours?: number;
}

export interface SignInChallenge {
  challengeToken: string;
  mfaEnrollmentRequired: boolean;
  expiresAt: string;
}

export interface NewSession {
  token: string;
  user: SessionUser;
}

export class AuthService {
  constructor(private readonly deps: AuthDeps) {}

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

  /** Records a failed attempt (password or second factor) and locks after the 5th in 15 minutes. */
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

  private async recordSuccess(emailHash: string, meta: RequestMeta): Promise<void> {
    await repo.insertLoginAttempt(this.deps.db, {
      emailHash,
      ipHash: meta.ipHash,
      succeeded: true,
      at: this.deps.clock.now(),
    });
  }

  // --- API-002 ------------------------------------------------------------------------------------------

  async signIn(email: string, password: string, meta: RequestMeta): Promise<SignInChallenge> {
    const { db, provider, keyring, clock } = this.deps;
    const emailHash = this.emailHash(email);
    await this.assertNotLocked(emailHash);

    const user = await repo.findUserByEmail(db, email.trim());
    const result = await provider.signInWithPassword(email.trim(), password);
    // Unknown e-mail and wrong password give the same answer (API-002).
    if (!result.ok || !user || result.userId !== user.id) {
      await this.recordFailure(emailHash, meta, user);
      throw new AppError('INVALID_CREDENTIALS');
    }

    const now = clock.now();
    const token = randomToken();
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS);
    await repo.insertChallenge(db, {
      tokenHash: sha256Hex(token),
      accountId: user.account_id,
      userId: user.id,
      providerSession: sealToBlob(keyring, result.accessToken, `challenge:${user.id}`),
      expiresAt,
      now,
    });
    return {
      challengeToken: token,
      mfaEnrollmentRequired: !verifiedTotp(result.factors),
      expiresAt: expiresAt.toISOString(),
    };
  }

  private async openChallenge(token: string, invalid: 'UNAUTHENTICATED' | 'MFA_CODE_INVALID') {
    const { db, keyring, clock } = this.deps;
    const challenge = await repo.findOpenChallenge(db, sha256Hex(token), clock.now());
    if (!challenge) throw new AppError(invalid);
    const user = await repo.findUserById(db, challenge.user_id);
    if (!user) throw new AppError(invalid);
    const accessToken = openBlob(keyring, challenge.provider_session, `challenge:${user.id}`).toString(
      'utf8',
    );
    return { challenge, user, accessToken };
  }

  // --- API-004 ------------------------------------------------------------------------------------------

  async startEnrollment(challengeToken: string): Promise<{ factorId: string; otpauthUri: string }> {
    const { challenge, accessToken } = await this.openChallenge(challengeToken, 'UNAUTHENTICATED');
    if (verifiedTotp(await this.deps.provider.listFactors(accessToken))) throw new AppError('CONFLICT');
    const enrollment = await this.deps.provider.enrollTotp(accessToken);
    await repo.setChallengeFactor(this.deps.db, challenge.id, enrollment.factorId);
    return enrollment;
  }

  // --- API-005 ------------------------------------------------------------------------------------------

  async confirmEnrollment(
    challengeToken: string,
    factorId: string,
    code: string,
    meta: RequestMeta,
  ): Promise<NewSession & { recoveryCodes: string[] }> {
    const { challenge, user, accessToken } = await this.openChallenge(challengeToken, 'MFA_CODE_INVALID');
    const emailHash = this.emailHash(user.email);
    await this.assertNotLocked(emailHash);
    const ok =
      challenge.enroll_factor_id === factorId &&
      (await this.deps.provider.verifyTotp(accessToken, factorId, code));
    if (!ok) {
      await this.recordFailure(emailHash, meta, user);
      throw new AppError('MFA_CODE_INVALID');
    }
    const { codes, hashes } = await generateRecoveryCodes();
    const session = await this.deps.db.transaction(async (tx) => {
      if (!(await repo.useChallenge(tx, challenge.id, this.deps.clock.now())))
        throw new AppError('MFA_CODE_INVALID');
      await repo.replaceRecoveryCodes(tx, user.id, hashes);
      await this.activity(tx, user.account_id, 'mfa_enrolled', meta, {});
      return this.createSession(tx, user, meta, { method: 'totp' });
    });
    await this.recordSuccess(emailHash, meta);
    await this.deps.provider.signOut(accessToken);
    return { ...session, recoveryCodes: codes };
  }

  // --- API-003 ------------------------------------------------------------------------------------------

  async verifySecondFactor(challengeToken: string, code: string, meta: RequestMeta): Promise<NewSession> {
    const { db, provider, clock } = this.deps;
    const { challenge, user, accessToken } = await this.openChallenge(challengeToken, 'MFA_CODE_INVALID');
    const emailHash = this.emailHash(user.email);
    await this.assertNotLocked(emailHash);

    let method: 'totp' | 'recovery_code';
    let ok = false;
    let recoveryId: string | undefined;
    if (RECOVERY_CODE_PATTERN.test(code)) {
      method = 'recovery_code';
      recoveryId = await matchRecoveryCode(code, await repo.unusedRecoveryCodes(db, user.id));
      ok = recoveryId !== undefined;
    } else {
      method = 'totp';
      const factor = verifiedTotp(await provider.listFactors(accessToken));
      ok = factor !== undefined && (await provider.verifyTotp(accessToken, factor.id, code));
    }
    if (!ok) {
      await this.recordFailure(emailHash, meta, user);
      throw new AppError('MFA_CODE_INVALID');
    }

    const session = await db.transaction(async (tx) => {
      const now = clock.now();
      if (!(await repo.useChallenge(tx, challenge.id, now))) throw new AppError('MFA_CODE_INVALID');
      if (recoveryId && !(await repo.useRecoveryCode(tx, recoveryId, now)))
        throw new AppError('MFA_CODE_INVALID');
      return this.createSession(tx, user, meta, { method });
    });
    await this.recordSuccess(emailHash, meta);
    await provider.signOut(accessToken);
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

  // --- API-007 ------------------------------------------------------------------------------------------

  async reauthenticate(
    user: SessionUser,
    password: string,
    code: string,
    meta: RequestMeta,
  ): Promise<{ reauthToken: string; expiresAt: string }> {
    const { db, provider, clock } = this.deps;
    const emailHash = this.emailHash(user.email);
    await this.assertNotLocked(emailHash);
    const row = await repo.findUserById(db, user.userId);

    const result = await provider.signInWithPassword(user.email, password);
    if (!result.ok || result.userId !== user.userId) {
      await this.recordFailure(emailHash, meta, row);
      throw new AppError('INVALID_CREDENTIALS');
    }
    try {
      const factor = verifiedTotp(result.factors);
      if (!factor || !(await provider.verifyTotp(result.accessToken, factor.id, code))) {
        await this.recordFailure(emailHash, meta, row);
        throw new AppError('MFA_CODE_INVALID');
      }
    } finally {
      await provider.signOut(result.accessToken);
    }

    const now = clock.now();
    const token = randomToken();
    const expiresAt = new Date(now.getTime() + REAUTH_TTL_MS);
    await repo.insertReauthGrant(db, {
      tokenHash: sha256Hex(token),
      sessionId: user.sessionId,
      expiresAt,
      now,
    });
    await this.recordSuccess(emailHash, meta);
    return { reauthToken: token, expiresAt: expiresAt.toISOString() };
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

  // --- FR-067 activity log ------------------------------------------------------------------------------

  async activity(
    db: Db,
    accountId: string,
    event: ActivityEvent,
    meta: RequestMeta | null,
    metadata: ActivityMetadata,
  ): Promise<void> {
    await repo.insertActivity(db, {
      accountId,
      event,
      ipHash: meta?.ipHash ?? null,
      userAgent: meta?.userAgent ?? null,
      metadata,
      at: this.deps.clock.now(),
    });
  }
}
