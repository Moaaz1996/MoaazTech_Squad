import { enqueueJob } from '@/lib/jobs';
import type { Db } from '@/lib/db/types';
import { jsonParam, one, toBuffer, toNumber } from '@/lib/db/types';

import type { EmailCodePurpose } from './email-code';
import type { ActivityEvent, ActivityMetadata, SessionUser } from './types';

/** SQL for the auth module. Every function takes explicit ids (ADR-016); no string-built SQL. */

export interface UserRow {
  id: string;
  account_id: string;
  email: string;
  role: SessionUser['role'];
  /** CR-017 (RULE-091): the optional authenticator app; read on the server only, never taken from the browser. */
  totp_enabled: boolean;
}

export async function findUserByEmail(db: Db, email: string): Promise<UserRow | undefined> {
  const [row] = await db.query<UserRow>(
    `select id, account_id, email, role, totp_enabled from public.app_user where lower(email) = lower($1)`,
    [email],
  );
  return row;
}

export async function findUserById(db: Db, userId: string): Promise<UserRow | undefined> {
  const [row] = await db.query<UserRow>(
    `select id, account_id, email, role, totp_enabled from public.app_user where id = $1`,
    [userId],
  );
  return row;
}

/**
 * CR-017 (RULE-091; API-117, API-119, EC-118/EC-119 repair): the only writer of the setting (the Data API cannot
 * change it). Returns false when the setting already had this value (another tab or request changed it, EC-144).
 */
export async function setTotpEnabled(db: Db, userId: string, enabled: boolean): Promise<boolean> {
  const rows = await db.query(
    `update public.app_user set totp_enabled = $2 where id = $1 and totp_enabled <> $2 returning id`,
    [userId, enabled],
  );
  return rows.length === 1;
}

/** CR-017: language and time zone of the security-code e-mail (the owner's settings; defaults as for new accounts). */
export async function mailContext(
  db: Db,
  accountId: string,
): Promise<{ language: 'ar' | 'en'; timeZone: string }> {
  const [row] = await db.query<{ ui_language: string; time_zone: string }>(
    `select ui_language, time_zone from public.owner_settings where account_id = $1`,
    [accountId],
  );
  return { language: row?.ui_language === 'ar' ? 'ar' : 'en', timeZone: row?.time_zone ?? 'Asia/Riyadh' };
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

// --- Challenges (sign-in, authenticator set-up) -------------------------------------------------------------

export interface ChallengeRow {
  id: string;
  account_id: string;
  user_id: string;
  provider_session: Buffer;
  enroll_factor_id: string | null;
  attempts: number;
  expires_at: Date;
  created_at: Date;
}

/**
 * CR-017: `sign_in` challenges serve the public sign-in steps (API-002, API-003, API-120); an `authenticator_on`
 * challenge (API-118, API-119) belongs to the signed-in session that started it. Neither is accepted for the other.
 */
export type ChallengeScope =
  { purpose: 'sign_in' } | { purpose: 'authenticator_on'; sessionId: string; userId: string };

export async function insertChallenge(
  db: Db,
  args: {
    tokenHash: string;
    accountId: string;
    userId: string;
    providerSession: Buffer;
    expiresAt: Date;
    now: Date;
    /** CR-017: the session that turns the authenticator app on (API-118); absent for sign-in. */
    sessionId?: string;
    /** CR-017 (API-118): the factor enrolled for this challenge. */
    enrollFactorId?: string;
  },
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into ops.auth_challenge
       (token_hash, account_id, user_id, provider_session, expires_at, created_at, purpose, session_id, enroll_factor_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id`,
    [
      args.tokenHash,
      args.accountId,
      args.userId,
      args.providerSession,
      args.expiresAt,
      args.now,
      args.sessionId ? 'authenticator_on' : 'sign_in',
      args.sessionId ?? null,
      args.enrollFactorId ?? null,
    ],
  );
  return one(rows).id;
}

const CHALLENGE_COLUMNS =
  'id, account_id, user_id, provider_session, enroll_factor_id, attempts, expires_at, created_at';

export async function findOpenChallenge(
  db: Db,
  tokenHash: string,
  now: Date,
  scope: ChallengeScope,
): Promise<ChallengeRow | undefined> {
  const [row] =
    scope.purpose === 'sign_in'
      ? await db.query<ChallengeRow>(
          `select ${CHALLENGE_COLUMNS} from ops.auth_challenge
           where token_hash = $1 and used_at is null and expires_at > $2 and purpose = 'sign_in'`,
          [tokenHash, now],
        )
      : await db.query<ChallengeRow>(
          `select ${CHALLENGE_COLUMNS} from ops.auth_challenge
           where token_hash = $1 and used_at is null and expires_at > $2 and purpose = 'authenticator_on'
             and session_id = $3 and user_id = $4`,
          [tokenHash, now, scope.sessionId, scope.userId],
        );
  return row
    ? { ...row, provider_session: toBuffer(row.provider_session), attempts: toNumber(row.attempts) }
    : undefined;
}

/** RULE-090 / Q-5: the step stays open until `until`, but never beyond 30 minutes after the password. */
export async function extendChallenge(db: Db, challengeId: string, until: Date): Promise<Date> {
  const rows = await db.query<{ expires_at: Date }>(
    `update ops.auth_challenge set expires_at = least($2::timestamptz, created_at + interval '30 minutes')
     where id = $1 returning expires_at`,
    [challengeId, until],
  );
  return new Date(one(rows).expires_at);
}

/** CR-017 EC-143: one more wrong first app code; returns the new count. */
export async function addChallengeAttempt(db: Db, challengeId: string): Promise<number> {
  const rows = await db.query<{ attempts: unknown }>(
    `update ops.auth_challenge set attempts = least(attempts + 1, 5) where id = $1 returning attempts`,
    [challengeId],
  );
  return toNumber(one(rows).attempts);
}

/** Ends every open challenge of the person with one of these purposes. */
export async function closeOpenChallenges(
  db: Db,
  userId: string,
  now: Date,
  purposes: ('sign_in' | 'authenticator_on')[],
): Promise<void> {
  await db.query(
    `update ops.auth_challenge set used_at = $2
     where user_id = $1 and used_at is null and purpose = any($3::text[])`,
    [userId, now, purposes],
  );
}

/** Marks a challenge used; false when another request used it first. */
export async function useChallenge(db: Db, challengeId: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update ops.auth_challenge set used_at = $2 where id = $1 and used_at is null returning id`,
    [challengeId, now],
  );
  return rows.length === 1;
}

// --- E-mailed codes (CR-017 RULE-090, RULE-094): only keyed hashes ------------------------------------------

/** A code is bound to a sign-in challenge or to a signed-in session (data-model.md §2.10). */
export type EmailCodeBinding = { challengeId: string } | { sessionId: string };

function bindingParams(binding: EmailCodeBinding): [string | null, string | null] {
  return 'challengeId' in binding ? [binding.challengeId, null] : [null, binding.sessionId];
}

/** Takes the person's code lock until the end of the transaction (limits are checked and the row written under it). */
export async function lockEmailCodes(db: Db, userId: string): Promise<void> {
  await db.query(`select pg_advisory_xact_lock(hashtext('msq-email-code:' || $1::text))`, [userId]);
}

/** Time of the newest code of this purpose (RULE-090: "Send a new code" after 60 seconds). */
export async function lastEmailCodeAt(
  db: Db,
  userId: string,
  purpose: EmailCodePurpose,
): Promise<Date | undefined> {
  const [row] = await db.query<{ created_at: Date }>(
    `select created_at from ops.auth_email_code where user_id = $1 and purpose = $2
     order by created_at desc limit 1`,
    [userId, purpose],
  );
  return row ? new Date(row.created_at) : undefined;
}

/** Codes sent to the person since `since`, oldest first (RULE-090: at most 5 in any 60 minutes). */
export async function emailCodeTimesSince(db: Db, userId: string, since: Date): Promise<Date[]> {
  const rows = await db.query<{ created_at: Date }>(
    `select created_at from ops.auth_email_code where user_id = $1 and created_at > $2 order by created_at`,
    [userId, since],
  );
  return rows.map((r) => new Date(r.created_at));
}

/** A new code ends the older open code of the same purpose and binding (only the newest is valid). */
export async function supersedeOpenEmailCodes(
  db: Db,
  purpose: EmailCodePurpose,
  binding: EmailCodeBinding,
  now: Date,
): Promise<void> {
  const [challengeId, sessionId] = bindingParams(binding);
  await db.query(
    `update ops.auth_email_code set superseded_at = $4
     where purpose = $1 and used_at is null and superseded_at is null
       and challenge_id is not distinct from $2 and session_id is not distinct from $3`,
    [purpose, challengeId, sessionId, now],
  );
}

export async function insertEmailCode(
  db: Db,
  args: {
    accountId: string;
    userId: string;
    purpose: EmailCodePurpose;
    binding: EmailCodeBinding;
    codeHash: string;
    now: Date;
    expiresAt: Date;
  },
): Promise<string> {
  const [challengeId, sessionId] = bindingParams(args.binding);
  const rows = await db.query<{ id: string }>(
    `insert into ops.auth_email_code
       (account_id, user_id, purpose, challenge_id, session_id, code_hash, created_at, expires_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [
      args.accountId,
      args.userId,
      args.purpose,
      challengeId,
      sessionId,
      args.codeHash,
      args.now,
      args.expiresAt,
    ],
  );
  return one(rows).id;
}

/** The provider's message id, never the code or the body (ADR-011 amendment CR-017 §1). */
export async function setEmailCodeDelivery(db: Db, id: string, deliveryId: string | null): Promise<void> {
  await db.query(`update ops.auth_email_code set delivery_id = $2 where id = $1`, [id, deliveryId]);
}

/** EC-110: a code whose e-mail could not be sent is removed at once (no usable code exists). */
export async function deleteEmailCode(db: Db, id: string): Promise<void> {
  await db.query(`delete from ops.auth_email_code where id = $1`, [id]);
}

export interface ActiveEmailCode {
  id: string;
  code_hash: string;
  /** Entries on this code including the one just claimed (1..5). */
  attempts: number;
}

/**
 * RULE-090 (SEC-027): claims one entry on the newest usable code of this purpose and binding, in ONE statement:
 * the counter is raised before the typed code is compared, and the row lock plus the re-checked `attempts < 5`
 * make sure no more than 5 entries are ever compared with one code, even when many requests arrive at once.
 * Undefined when no usable code is left (unused, not superseded, not expired, fewer than 5 entries).
 */
export async function claimEmailCodeEntry(
  db: Db,
  userId: string,
  purpose: EmailCodePurpose,
  binding: EmailCodeBinding,
  now: Date,
): Promise<ActiveEmailCode | undefined> {
  const [challengeId, sessionId] = bindingParams(binding);
  const [row] = await db.query<{ id: string; code_hash: string; attempts: unknown }>(
    `update ops.auth_email_code set attempts = attempts + 1
     where id = (
         select id from ops.auth_email_code
         where user_id = $1 and purpose = $2 and challenge_id is not distinct from $3
           and session_id is not distinct from $4 and used_at is null and superseded_at is null
           and expires_at > $5 and attempts < 5
         order by created_at desc limit 1)
       and used_at is null and superseded_at is null and expires_at > $5 and attempts < 5
     returning id, code_hash, attempts`,
    [userId, purpose, challengeId, sessionId, now],
  );
  return row ? { id: row.id, code_hash: row.code_hash, attempts: toNumber(row.attempts) } : undefined;
}

/** RULE-090: a wrong entry that used the 5th claim ends the code. */
export async function endEmailCodeIfExhausted(db: Db, id: string, now: Date): Promise<void> {
  await db.query(
    `update ops.auth_email_code set superseded_at = $2
     where id = $1 and attempts >= 5 and superseded_at is null and used_at is null`,
    [id, now],
  );
}

/** Single use: false when the code was used, superseded or ended meanwhile (two requests at once). */
export async function useEmailCode(db: Db, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update ops.auth_email_code set used_at = $2
     where id = $1 and used_at is null and superseded_at is null and expires_at > $2 returning id`,
    [id, now],
  );
  return rows.length === 1;
}

/** Retention (P): rows are deleted 24 hours after they expired. */
export async function purgeExpiredEmailCodes(db: Db, accountId: string, before: Date): Promise<number> {
  const rows = await db.query(
    `delete from ops.auth_email_code where account_id = $1 and expires_at < $2 returning id`,
    [accountId, before],
  );
  return rows.length;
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

export interface SessionRow extends Omit<UserRow, 'totp_enabled'> {
  session_id: string;
  last_activity_at: Date;
  /** Sign-in time: the 12-hour maximum lifetime counts from here (RULE-065, CR-007 D-1). */
  created_at: Date;
}

export async function findLiveSession(db: Db, tokenHash: string): Promise<SessionRow | undefined> {
  const [row] = await db.query<SessionRow>(
    `select s.id as session_id, s.last_activity_at, s.created_at, u.id, u.account_id, u.email, u.role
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
