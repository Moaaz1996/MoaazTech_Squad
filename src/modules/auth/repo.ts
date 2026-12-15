import { enqueueJob } from '@/lib/jobs';
import type { Db } from '@/lib/db/types';
import { jsonParam, one, toBuffer, toNumber } from '@/lib/db/types';

import type { ActivityEvent, ActivityMetadata, SessionUser } from './types';

/** SQL for the auth module. Every function takes explicit ids (ADR-016); no string-built SQL. */

export interface UserRow {
  id: string;
  account_id: string;
  email: string;
  role: SessionUser['role'];
  /** CR-016 (RULE-088): read on the server for every sign-in decision; never taken from the browser. */
  second_factor_enabled: boolean;
}

export async function findUserByEmail(db: Db, email: string): Promise<UserRow | undefined> {
  const [row] = await db.query<UserRow>(
    `select id, account_id, email, role, second_factor_enabled from public.app_user where lower(email) = lower($1)`,
    [email],
  );
  return row;
}

export async function findUserById(db: Db, userId: string): Promise<UserRow | undefined> {
  const [row] = await db.query<UserRow>(
    `select id, account_id, email, role, second_factor_enabled from public.app_user where id = $1`,
    [userId],
  );
  return row;
}

/** CR-016 (RULE-088, API-117, API-119): the only writer of the setting (the Data API cannot change it). */
export async function setSecondFactorEnabled(db: Db, userId: string, enabled: boolean): Promise<void> {
  await db.query(`update public.app_user set second_factor_enabled = $2 where id = $1`, [userId, enabled]);
}

/** CR-012 (RULE-081): the person's display name, or null. Read only where the app shows it (D-2). */
export async function findDisplayName(db: Db, userId: string): Promise<string | null> {
  const [row] = await db.query<{ display_name: string | null }>(
    `select display_name from public.app_user where id = $1`,
    [userId],
  );
  return row?.display_name ?? null;
}

/** CR-012 API-113: sets or clears (null) the person's display name; already normalised by the domain layer. */
export async function updateDisplayName(db: Db, userId: string, displayName: string | null): Promise<void> {
  await db.query(`update public.app_user set display_name = $2 where id = $1`, [userId, displayName]);
}

export async function countOwners(db: Db): Promise<number> {
  return toNumber(
    one(await db.query<{ n: unknown }>(`select count(*) as n from public.app_user where role = 'owner'`)).n,
  );
}

// --- RULE-066 lockout -----------------------------------------------------------------------------------

export async function lockedUntil(db: Db, emailHash: string): Promise<Date | undefined> {
  const [row] = await db.query<{ locked_until: Date }>(
    `select locked_until from ops.auth_lockout where email_hash = $1`,
    [emailHash],
  );
  return row ? new Date(row.locked_until) : undefined;
}

export async function insertLoginAttempt(
  db: Db,
  args: { emailHash: string; ipHash: string; succeeded: boolean; at: Date },
): Promise<void> {
  await db.query(
    `insert into ops.login_attempt (email_hash, ip_hash, succeeded, created_at) values ($1, $2, $3, $4)`,
    [args.emailHash, args.ipHash, args.succeeded, args.at],
  );
}

/**
 * Failures that count towards the next lockout: inside the window, after the last success and after the
 * end of the previous lockout.
 */
export async function countRecentFailures(db: Db, emailHash: string, since: Date): Promise<number> {
  const rows = await db.query<{ n: unknown }>(
    `select count(*) as n from ops.login_attempt a
     where a.email_hash = $1 and not a.succeeded and a.created_at > $2
       and a.created_at > coalesce((select max(s.created_at) from ops.login_attempt s
                                    where s.email_hash = $1 and s.succeeded), '-infinity')
       and a.created_at > coalesce((select l.locked_until from ops.auth_lockout l where l.email_hash = $1), '-infinity')`,
    [emailHash, since],
  );
  return toNumber(one(rows).n);
}

export async function setLockout(db: Db, emailHash: string, until: Date): Promise<void> {
  await db.query(
    `insert into ops.auth_lockout (email_hash, locked_until) values ($1, $2)
     on conflict (email_hash) do update set locked_until = excluded.locked_until`,
    [emailHash, until],
  );
}

/** RULE-066: the lockout e-mail is sent by the job runner (`email.lockout`, ADR-007); the payload holds ids only. */
export async function enqueueLockoutEmail(
  db: Db,
  user: UserRow,
  lockedUntilAt: Date,
  now: Date,
): Promise<void> {
  await enqueueJob(
    db,
    {
      accountId: user.account_id,
      kind: 'email.lockout',
      payload: { userId: user.id },
      dedupeKey: `lockout:${user.id}:${lockedUntilAt.toISOString()}`,
    },
    now,
  );
}

// --- Sign-in challenges ---------------------------------------------------------------------------------

export interface ChallengeRow {
  id: string;
  account_id: string;
  user_id: string;
  provider_session: Buffer;
  enroll_factor_id: string | null;
  expires_at: Date;
}

/**
 * CR-016: `sign_in` challenges serve the public sign-in steps (API-003..API-005); an `enable_second_factor`
 * challenge (API-118, API-119) belongs to the signed-in session that started it. Neither is accepted for the other.
 */
export type ChallengePurpose =
  { purpose: 'sign_in' } | { purpose: 'enable_second_factor'; sessionId: string; userId: string };

export async function insertChallenge(
  db: Db,
  args: {
    tokenHash: string;
    accountId: string;
    userId: string;
    providerSession: Buffer;
    expiresAt: Date;
    now: Date;
    /** CR-016: the session that turns the second factor on (API-118); absent for sign-in. */
    sessionId?: string;
    /** CR-016 (API-118): the factor enrolled for this challenge (API-004 sets it later with setChallengeFactor). */
    enrollFactorId?: string;
  },
): Promise<void> {
  await db.query(
    `insert into ops.auth_challenge
       (token_hash, account_id, user_id, provider_session, expires_at, created_at, purpose, session_id, enroll_factor_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
    [
      args.tokenHash,
      args.accountId,
      args.userId,
      args.providerSession,
      args.expiresAt,
      args.now,
      args.sessionId ? 'enable_second_factor' : 'sign_in',
      args.sessionId ?? null,
      args.enrollFactorId ?? null,
    ],
  );
}

export async function findOpenChallenge(
  db: Db,
  tokenHash: string,
  now: Date,
  scope: ChallengePurpose,
): Promise<ChallengeRow | undefined> {
  const [row] =
    scope.purpose === 'sign_in'
      ? await db.query<ChallengeRow>(
          `select id, account_id, user_id, provider_session, enroll_factor_id, expires_at from ops.auth_challenge
           where token_hash = $1 and used_at is null and expires_at > $2 and purpose = 'sign_in'`,
          [tokenHash, now],
        )
      : await db.query<ChallengeRow>(
          `select id, account_id, user_id, provider_session, enroll_factor_id, expires_at from ops.auth_challenge
           where token_hash = $1 and used_at is null and expires_at > $2 and purpose = 'enable_second_factor'
             and session_id = $3 and user_id = $4`,
          [tokenHash, now, scope.sessionId, scope.userId],
        );
  return row ? { ...row, provider_session: toBuffer(row.provider_session) } : undefined;
}

export async function setChallengeFactor(db: Db, challengeId: string, factorId: string): Promise<void> {
  await db.query(`update ops.auth_challenge set enroll_factor_id = $2 where id = $1`, [
    challengeId,
    factorId,
  ]);
}

/** CR-016 (API-117): every open challenge of the person ends when the second factor is turned off. */
export async function closeOpenChallenges(db: Db, userId: string, now: Date): Promise<void> {
  await db.query(`update ops.auth_challenge set used_at = $2 where user_id = $1 and used_at is null`, [
    userId,
    now,
  ]);
}

/** Marks a challenge used; false when another request used it first. */
export async function useChallenge(db: Db, challengeId: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update ops.auth_challenge set used_at = $2 where id = $1 and used_at is null returning id`,
    [challengeId, now],
  );
  return rows.length === 1;
}

// --- Recovery codes -------------------------------------------------------------------------------------

export async function replaceRecoveryCodes(db: Db, userId: string, hashes: string[]): Promise<void> {
  await db.query(`delete from ops.mfa_recovery_code where user_id = $1`, [userId]);
  for (const hash of hashes) {
    await db.query(`insert into ops.mfa_recovery_code (user_id, code_hash) values ($1, $2)`, [userId, hash]);
  }
}

/** CR-016 (API-117, RULE-088): turning the second factor off makes every recovery code unusable. */
export async function deleteRecoveryCodes(db: Db, userId: string): Promise<number> {
  const rows = await db.query(`delete from ops.mfa_recovery_code where user_id = $1 returning id`, [userId]);
  return rows.length;
}

export async function unusedRecoveryCodes(
  db: Db,
  userId: string,
): Promise<{ id: string; code_hash: string }[]> {
  return db.query(`select id, code_hash from ops.mfa_recovery_code where user_id = $1 and used_at is null`, [
    userId,
  ]);
}

export async function useRecoveryCode(db: Db, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update ops.mfa_recovery_code set used_at = $2 where id = $1 and used_at is null returning id`,
    [id, now],
  );
  return rows.length === 1;
}

// --- Sessions (RULE-065) --------------------------------------------------------------------------------

export async function insertSession(
  db: Db,
  args: {
    accountId: string;
    userId: string;
    tokenHash: string;
    ipHash: string;
    userAgent: string | null;
    now: Date;
  },
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into ops.user_session (account_id, user_id, token_hash, ip_hash, user_agent, last_activity_at, created_at)
     values ($1, $2, $3, $4, $5, $6, $6) returning id`,
    [args.accountId, args.userId, args.tokenHash, args.ipHash, args.userAgent, args.now],
  );
  return one(rows).id;
}

export interface SessionRow extends UserRow {
  session_id: string;
  last_activity_at: Date;
  /** Sign-in time: the 12-hour maximum lifetime counts from here (RULE-065, CR-007 D-1). */
  created_at: Date;
}

export async function findLiveSession(db: Db, tokenHash: string): Promise<SessionRow | undefined> {
  const [row] = await db.query<SessionRow>(
    `select s.id as session_id, s.last_activity_at, s.created_at, u.id, u.account_id, u.email, u.role,
            u.second_factor_enabled
     from ops.user_session s join public.app_user u on u.id = s.user_id
     where s.token_hash = $1 and s.revoked_at is null`,
    [tokenHash],
  );
  return row;
}

export async function touchSession(db: Db, sessionId: string, now: Date): Promise<void> {
  await db.query(`update ops.user_session set last_activity_at = $2 where id = $1`, [sessionId, now]);
}

export async function revokeSession(db: Db, sessionId: string, now: Date): Promise<void> {
  await db.query(`update ops.user_session set revoked_at = $2 where id = $1 and revoked_at is null`, [
    sessionId,
    now,
  ]);
}

/**
 * CR-016 (Q-12, EC-105): ends every other live session of the person; the current one stays. Returns how many
 * were ended. Their re-authentication grants become useless with them (grants are checked against a live session).
 */
export async function revokeOtherSessions(
  db: Db,
  userId: string,
  keepSessionId: string,
  now: Date,
): Promise<number> {
  const rows = await db.query(
    `update ops.user_session set revoked_at = $3
     where user_id = $1 and id <> $2 and revoked_at is null returning id`,
    [userId, keepSessionId, now],
  );
  return rows.length;
}

// --- Re-authentication grants (API-007) -----------------------------------------------------------------

export async function insertReauthGrant(
  db: Db,
  args: { tokenHash: string; sessionId: string; expiresAt: Date; now: Date },
): Promise<void> {
  await db.query(
    `insert into ops.reauth_grant (token_hash, session_id, expires_at, created_at) values ($1, $2, $3, $4)`,
    [args.tokenHash, args.sessionId, args.expiresAt, args.now],
  );
}

export async function hasReauthGrant(
  db: Db,
  tokenHash: string,
  sessionId: string,
  now: Date,
): Promise<boolean> {
  const rows = await db.query(
    `select 1 from ops.reauth_grant where token_hash = $1 and session_id = $2 and expires_at > $3`,
    [tokenHash, sessionId, now],
  );
  return rows.length === 1;
}

// --- Activity log (FR-067) ------------------------------------------------------------------------------

export async function insertActivity(
  db: Db,
  args: {
    accountId: string;
    event: ActivityEvent;
    ipHash: string | null;
    userAgent: string | null;
    metadata: ActivityMetadata;
    at: Date;
  },
): Promise<void> {
  await db.query(
    `insert into public.activity_log (account_id, event, ip_hash, user_agent, metadata, created_at)
     values ($1, $2, $3, $4, $5::jsonb, $6)`,
    [args.accountId, args.event, args.ipHash, args.userAgent, jsonParam(args.metadata), args.at],
  );
}
