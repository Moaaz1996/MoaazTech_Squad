import { enqueueJob } from '@/lib/jobs';
import type { Db } from '@/lib/db/types';
import { jsonParam, one, toBuffer, toNumber } from '@/lib/db/types';

import type { EmailCodePurpose } from './email-code';
import type { ActivityEvent, ActivityMetadata, SessionUser } from './types';

/**
 * SQL for the auth module. Every function takes explicit ids (ADR-016); no string-built SQL.
 * CR-020 C1: runs on the global connection (`msq_global`): logins (`identity.login`), sessions, challenges, codes,
 * lockouts. The account of a login is found by the definer look-ups `app.default_account_for()` and
 * `app.open_account_role()` (SEC-070). CR-020 C2b: a login that can open no account has a null account and role.
 */

export interface UserRow {
  id: string;
  /** CR-020 C1: the account a sign-in opens (the last used one, else the individual account); C2b: null = none. */
  account_id: string | null;
  email: string;
  /** CR-020 C1: the role in that account (`membership.role`); null without an account. */
  role: SessionUser['role'] | null;
  /** CR-017 (RULE-091): the optional authenticator app; read on the server only, never taken from the browser. */
  totp_enabled: boolean;
}

const USER_SELECT = `
  select x.id, x.account_id, x.email, app.open_account_role(x.id, x.account_id) as role, x.totp_enabled
  from (select u.id, u.email, l.totp_enabled, app.default_account_for(u.id) as account_id
        from public.app_user u join identity.login l on l.user_id = u.id
        where l.state <> 'deactivated' and %WHERE%) x`;

export async function findUserByEmail(db: Db, email: string): Promise<UserRow | undefined> {
  const [row] = await db.query<UserRow>(USER_SELECT.replace('%WHERE%', 'lower(u.email) = lower($1)'), [
    email,
  ]);
  return row;
}

export async function findUserById(db: Db, userId: string): Promise<UserRow | undefined> {
  const [row] = await db.query<UserRow>(USER_SELECT.replace('%WHERE%', 'u.id = $1'), [userId]);
  return row;
}

/** CR-020 C3 (RULE-123): the staff deactivated this login. */
export async function loginDeactivated(db: Db, userId: string): Promise<boolean> {
  const rows = await db.query(`select 1 from identity.login where user_id = $1 and state = 'deactivated'`, [
    userId,
  ]);
  return rows.length > 0;
}

/**
 * CR-017 (RULE-091; API-117, API-119, EC-118/EC-119 repair): the only writer of the setting (the Data API cannot
 * change it). Returns false when the setting already had this value (another tab or request changed it, EC-144).
 */
export async function setTotpEnabled(db: Db, userId: string, enabled: boolean): Promise<boolean> {
  const rows = await db.query(
    `update identity.login set totp_enabled = $2 where user_id = $1 and totp_enabled <> $2 returning user_id`,
    [userId, enabled],
  );
  // EC-247 (RULE-136): without the app there are no backup codes, whichever way it was switched off.
  if (!enabled) await db.query(`delete from identity.mfa_backup_code where user_id = $1`, [userId]);
  return rows.length === 1;
}

// --- Backup codes of a login that uses the authenticator app (RULE-136; ADR-004 rev 3c) ---------------------

/** Holds the login row until the transaction ends; whether its app is on. */
export async function lockAppState(db: Db, userId: string): Promise<boolean> {
  const [row] = await db.query<{ totp_enabled: boolean }>(
    `select totp_enabled from identity.login where user_id = $1 for update`,
    [userId],
  );
  return row?.totp_enabled === true;
}

export async function replaceBackupCodes(
  db: Db,
  userId: string,
  setId: string,
  hashes: readonly string[],
  now: Date,
): Promise<void> {
  await db.query(`delete from identity.mfa_backup_code where user_id = $1`, [userId]);
  await db.query(
    `insert into identity.mfa_backup_code (user_id, set_id, code_hash, created_at)
     select $1, $2, h, $4 from unnest($3::text[]) as h`,
    [userId, setId, hashes, now],
  );
}

export async function findUnusedBackupCode(
  db: Db,
  userId: string,
  hashes: readonly string[],
): Promise<string | undefined> {
  const [row] = await db.query<{ id: string }>(
    `select id from identity.mfa_backup_code
     where user_id = $1 and code_hash = any ($2::text[]) and used_at is null`,
    [userId, hashes],
  );
  return row?.id;
}

/** Single use, also for two requests at the same moment. */
export async function spendBackupCode(db: Db, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update identity.mfa_backup_code set used_at = $2 where id = $1 and used_at is null returning id`,
    [id, now],
  );
  return rows.length === 1;
}

export async function backupCodeStatus(
  db: Db,
  userId: string,
): Promise<{ remaining: number; created_at: Date | null }> {
  const [row] = await db.query<{ remaining: number; created_at: Date | null }>(
    `select (count(*) filter (where used_at is null))::int as remaining, max(created_at) as created_at
     from identity.mfa_backup_code where user_id = $1`,
    [userId],
  );
  return row ?? { remaining: 0, created_at: null };
}

/**
 * CR-017: language and time zone of the security-code e-mail. CR-020 C2b: the person's own in this account, or without
 * an account the ones of the account used last (defaults as for new accounts).
 */
export async function mailContext(
  db: Db,
  userId: string,
  accountId: string | null,
): Promise<{ language: 'ar' | 'en'; timeZone: string }> {
  const [row] = await db.query<{ ui_language: string; time_zone: string }>(
    `select ui_language, time_zone from app.member_preferences($1, $2)`,
    [userId, accountId],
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
    one(await db.query<{ n: unknown }>(`select count(*) as n from public.membership where role = 'owner'`)).n,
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
      userId: user.id,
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
  account_id: string | null;
  user_id: string;
  provider_session: Buffer;
  enroll_factor_id: string | null;
  attempts: number;
  expires_at: Date;
  created_at: Date;
  /** CR-017 RULE-096 (sign_in): the typed password had fewer than 8 characters. */
  password_change_required: boolean | null;
  /** CR-017 RULE-092 (password_change): keyed HMAC of the new password checked at API-122. */
  new_password_hmac: string | null;
  /** CR-017 RULE-095 (password_reset): reset code accepted (API-126). */
  email_verified_at: Date | null;
  /** CR-017 RULE-095 (password_reset): app code accepted (API-127). */
  totp_verified_at: Date | null;
}

export type ChallengePurpose = 'sign_in' | 'authenticator_on' | 'password_change' | 'password_reset';

/**
 * CR-017: `sign_in` challenges serve the public sign-in steps (API-002, API-003, API-120); an `authenticator_on`
 * challenge (API-118, API-119) belongs to the signed-in session that started it. Neither is accepted for the other.
 */
export type ChallengeScope =
  | { purpose: 'sign_in' }
  | { purpose: 'authenticator_on' | 'password_change'; sessionId: string; userId: string };

export async function insertChallenge(
  db: Db,
  args: {
    tokenHash: string;
    accountId: string | null;
    userId: string;
    providerSession: Buffer;
    expiresAt: Date;
    now: Date;
    /** CR-017: the session that turns the authenticator app on (API-118); absent for sign-in. */
    sessionId?: string;
    /** CR-017 (API-118): the factor enrolled for this challenge. */
    enrollFactorId?: string;
    /** CR-017 B3: defaults to `authenticator_on` with a session and `sign_in` without. */
    purpose?: ChallengePurpose;
    /** CR-017 RULE-096 (sign_in): the password had fewer than 8 characters. */
    passwordChangeRequired?: boolean;
    /** CR-017 RULE-092 (password_change): keyed HMAC of the new password. */
    newPasswordHmac?: string;
  },
): Promise<string> {
  const purpose = args.purpose ?? (args.sessionId ? 'authenticator_on' : 'sign_in');
  const rows = await db.query<{ id: string }>(
    `insert into ops.auth_challenge
       (token_hash, account_id, user_id, provider_session, expires_at, created_at, purpose, session_id,
        enroll_factor_id, password_change_required, new_password_hmac)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
    [
      args.tokenHash,
      args.accountId,
      args.userId,
      args.providerSession,
      args.expiresAt,
      args.now,
      purpose,
      args.sessionId ?? null,
      args.enrollFactorId ?? null,
      purpose === 'sign_in' ? (args.passwordChangeRequired ?? false) : null,
      args.newPasswordHmac ?? null,
    ],
  );
  return one(rows).id;
}

const CHALLENGE_COLUMNS =
  'id, account_id, user_id, provider_session, enroll_factor_id, attempts, expires_at, created_at, ' +
  'password_change_required, new_password_hmac, email_verified_at, totp_verified_at';

function challengeRow(row: ChallengeRow): ChallengeRow {
  return { ...row, provider_session: toBuffer(row.provider_session), attempts: toNumber(row.attempts) };
}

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
           where token_hash = $1 and used_at is null and expires_at > $2 and purpose = $5
             and session_id = $3 and user_id = $4`,
          [tokenHash, now, scope.sessionId, scope.userId, scope.purpose],
        );
  return row ? challengeRow(row) : undefined;
}

// --- CR-017 B3: password change and reset attempts ------------------------------------------------------------

/** RULE-095: the newest open reset of the person whose code was not yet accepted (API-126). */
export async function findOpenResetForUser(
  db: Db,
  userId: string,
  now: Date,
): Promise<ChallengeRow | undefined> {
  const [row] = await db.query<ChallengeRow>(
    `select ${CHALLENGE_COLUMNS} from ops.auth_challenge
     where user_id = $1 and purpose = 'password_reset' and used_at is null and email_verified_at is null
       and expires_at > $2
     order by created_at desc limit 1`,
    [userId, now],
  );
  return row ? challengeRow(row) : undefined;
}

/** RULE-095: an open reset whose code was accepted, found by its reset token (API-127, API-128). */
export async function findResetByToken(
  db: Db,
  tokenHash: string,
  now: Date,
): Promise<ChallengeRow | undefined> {
  const [row] = await db.query<ChallengeRow>(
    `select ${CHALLENGE_COLUMNS} from ops.auth_challenge
     where token_hash = $1 and purpose = 'password_reset' and used_at is null and email_verified_at is not null
       and expires_at > $2`,
    [tokenHash, now],
  );
  return row ? challengeRow(row) : undefined;
}

/**
 * API-126 success: the reset code is accepted once; the challenge gets the hash of the new reset token (the token
 * made at API-125 was never given out) and 10 more minutes, never beyond 30 minutes after API-125 (EC-137).
 */
export async function acceptResetCode(
  db: Db,
  challengeId: string,
  tokenHash: string,
  now: Date,
  until: Date,
): Promise<Date | undefined> {
  const [row] = await db.query<{ expires_at: Date }>(
    `update ops.auth_challenge
       set email_verified_at = $3, token_hash = $2,
           expires_at = least($4::timestamptz, created_at + interval '30 minutes')
     where id = $1 and used_at is null and email_verified_at is null and expires_at > $3
     returning expires_at`,
    [challengeId, tokenHash, now, until],
  );
  return row ? new Date(row.expires_at) : undefined;
}

/** API-127 success: the app code is accepted (once). */
export async function acceptResetAppCode(db: Db, challengeId: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update ops.auth_challenge set totp_verified_at = $2
     where id = $1 and used_at is null and totp_verified_at is null and expires_at > $2 returning id`,
    [challengeId, now],
  );
  return rows.length === 1;
}

/**
 * Claims a change or reset attempt before the identity provider is asked to set the password: exactly one request
 * wins (EC-125); `password_set_at` lets the Send Email Hook recognise the provider notification the app caused.
 */
export async function claimPasswordAttempt(
  db: Db,
  challengeId: string,
  now: Date,
  save: { tokenHash: string; deadline: Date; sealedPassword: Buffer },
): Promise<boolean> {
  // CR-018 RULE-099: the attempt is claimed and the save starts `pending` with the sealed copy of the new password
  // (Q-6 option A; DEV-172: written at the claim so a crash before any answer is still finished by the job).
  const rows = await db.query(
    `update ops.auth_challenge
       set used_at = $2, password_set_at = $2, save_state = 'pending', save_token_hash = $3,
           save_deadline = $4, pending_password = $5, save_finished_at = null
     where id = $1 and used_at is null and expires_at > $2 returning id`,
    [challengeId, now, save.tokenHash, save.deadline, save.sealedPassword],
  );
  return rows.length === 1;
}

// --- CR-018 RULE-099: a certain save result ------------------------------------------------------------------

export type SaveState = 'pending' | 'saved' | 'not_saved';

/** Serialises the password saves of one person until the end of the transaction (409 PASSWORD_SAVE_PENDING). */
export async function lockPasswordSaves(db: Db, userId: string): Promise<void> {
  await db.query(`select pg_advisory_xact_lock(hashtext('msq-password-save:' || $1::text))`, [userId]);
}

/** RULE-099 / EC-167: a save of this person is still pending (also `Me.passwordSavePending`). */
export async function hasPendingPasswordSave(db: Db, userId: string): Promise<boolean> {
  const rows = await db.query(
    `select 1 from ops.auth_challenge where user_id = $1 and save_state = 'pending' limit 1`,
    [userId],
  );
  return rows.length > 0;
}

export interface PendingSaveRow {
  id: string;
  account_id: string | null;
  user_id: string;
  purpose: 'password_change' | 'password_reset';
  pending_password: Buffer;
  save_deadline: Date;
}

/** A pending save with its sealed copy (the background check only; the copy is opened in memory). */
export async function findPendingSave(db: Db, challengeId: string): Promise<PendingSaveRow | undefined> {
  const [row] = await db.query<PendingSaveRow>(
    `select id, account_id, user_id, purpose, pending_password, save_deadline from ops.auth_challenge
     where id = $1 and save_state = 'pending'`,
    [challengeId],
  );
  return row
    ? { ...row, pending_password: toBuffer(row.pending_password), save_deadline: new Date(row.save_deadline) }
    : undefined;
}

/** Current state of a save (null before any save). */
export async function saveStateOf(db: Db, challengeId: string): Promise<SaveState | null | undefined> {
  const [row] = await db.query<{ save_state: SaveState | null }>(
    `select save_state from ops.auth_challenge where id = $1`,
    [challengeId],
  );
  return row?.save_state;
}

/**
 * The result, exactly once (EC-169): moves `pending` to `saved` or `not_saved` and deletes the sealed copy in the
 * same statement. Returns the attempt when this call wrote the result, undefined when another one did first.
 */
export async function finishPasswordSave(
  db: Db,
  challengeId: string,
  state: 'saved' | 'not_saved',
  now: Date,
): Promise<
  { account_id: string | null; user_id: string; purpose: 'password_change' | 'password_reset' } | undefined
> {
  const [row] = await db.query<{
    account_id: string | null;
    user_id: string;
    purpose: 'password_change' | 'password_reset';
  }>(
    `update ops.auth_challenge
       set save_state = $2, pending_password = null, save_finished_at = $3,
           completed_at = case when $2 = 'saved' then $3 else completed_at end
     where id = $1 and save_state = 'pending'
     returning account_id, user_id, purpose`,
    [challengeId, state, now],
  );
  return row;
}

/** API-129: the save behind a `saveToken` (state and result time only). */
export async function findSaveByToken(
  db: Db,
  tokenHash: string,
): Promise<{ save_state: SaveState; save_finished_at: Date | null } | undefined> {
  const [row] = await db.query<{ save_state: SaveState; save_finished_at: Date | null }>(
    `select save_state, save_finished_at from ops.auth_challenge
     where save_token_hash = $1 and save_state is not null`,
    [tokenHash],
  );
  return row
    ? { ...row, save_finished_at: row.save_finished_at ? new Date(row.save_finished_at) : null }
    : undefined;
}

/** The background check of one pending save (payload: the attempt id only, data-model.md §6). */
export async function enqueuePasswordSaveCheck(
  db: Db,
  args: { accountId: string | null; userId: string; challengeId: string },
  runAt: Date,
  now: Date,
): Promise<void> {
  await enqueueJob(
    db,
    {
      accountId: args.accountId,
      userId: args.userId,
      kind: 'auth.password_save_check',
      payload: { challengeId: args.challengeId },
      runAt,
      dedupeKey: `password_save_check:${args.challengeId}:${runAt.getTime()}`,
      maxAttempts: 3,
    },
    now,
  );
}

/** The result is written: queued checks of this save are not needed. */
export async function cancelPasswordSaveChecks(db: Db, challengeId: string, now: Date): Promise<void> {
  await db.query(
    `update ops.job set status = 'cancelled', updated_at = $2
     where kind = 'auth.password_save_check' and status = 'queued' and payload->>'challengeId' = $1`,
    [challengeId, now],
  );
}

/** Hourly resume (EC-169): pending saves of the account with no queued or running check. */
export async function pendingSavesWithoutCheck(
  db: Db,
  accountId: string | null,
): Promise<{ id: string; user_id: string }[]> {
  return db.query<{ id: string; user_id: string }>(
    `select c.id, c.user_id from ops.auth_challenge c
     where c.account_id is not distinct from $1 and c.save_state = 'pending'
       and not exists (
         select 1 from ops.job j
         where j.kind = 'auth.password_save_check' and j.status in ('queued', 'running')
           and j.payload->>'challengeId' = c.id::text)`,
    [accountId],
  );
}

/** A reset whose new password the provider refused stays usable until it expires (another password can be tried). */
export async function reopenPasswordAttempt(db: Db, challengeId: string): Promise<void> {
  await db.query(
    `update ops.auth_challenge set used_at = null, password_set_at = null
     where id = $1 and completed_at is null`,
    [challengeId],
  );
}

/**
 * DEV-160 / SEC-031: the provider refused the new password of a change, so the app did not set it; the hook must
 * not treat a later provider "password changed" notice as the app's own.
 */
export async function clearPasswordSetAt(db: Db, challengeId: string): Promise<void> {
  await db.query(
    `update ops.auth_challenge set password_set_at = null where id = $1 and completed_at is null`,
    [challengeId],
  );
}

/**
 * Marks the final step done (the row is locked until the end of the transaction): `claimed` the first time,
 * `done` when it already ran (the request and the retried job never both run it), `missing` without a row.
 */
export async function completePasswordAttempt(
  db: Db,
  challengeId: string,
  now: Date,
): Promise<'claimed' | 'done' | 'missing'> {
  const rows = await db.query(
    `update ops.auth_challenge set completed_at = $2 where id = $1 and completed_at is null returning id`,
    [challengeId, now],
  );
  if (rows.length === 1) return 'claimed';
  const exists = await db.query(`select 1 from ops.auth_challenge where id = $1`, [challengeId]);
  return exists.length === 1 ? 'done' : 'missing';
}

/**
 * DEV-160: the app itself asked the provider to set this person's password since `since`. CR-018 (RULE-099): also
 * while a save is pending (the provider may apply it at any moment) and up to 10 minutes after a "saved" result.
 */
export async function appSetPasswordSince(db: Db, userId: string, since: Date): Promise<boolean> {
  const rows = await db.query(
    `select 1 from ops.auth_challenge
     where user_id = $1
       and (password_set_at >= $2 or save_state = 'pending' or (save_state = 'saved' and save_finished_at >= $2))
     limit 1`,
    [userId, since],
  );
  return rows.length > 0;
}

/** SEC-028: an authenticator set-up of the app's own switch is open (the provider's "factor enrolled" is ours). */
export async function hasOpenAuthenticatorSetup(db: Db, userId: string, since: Date): Promise<boolean> {
  const rows = await db.query(
    `select 1 from ops.auth_challenge
     where user_id = $1 and purpose = 'authenticator_on' and (used_at is null or used_at >= $2) limit 1`,
    [userId, since],
  );
  return rows.length > 0;
}

/** RULE-095: only the account's verified address receives a reset code (RULE-046). */
export async function emailVerified(db: Db, userId: string): Promise<boolean> {
  const [row] = await db.query<{ ok: boolean }>(`select app.login_email_verified($1) as ok`, [userId]);
  return row?.ok === true;
}

/**
 * RULE-092 / RULE-095: every app session of the person ends (the current one included); re-authentication grants
 * go with them; every open challenge (sign-in, set-up, change, reset) is closed and every open e-mailed code ends.
 * Returns the number of sessions ended.
 */
export async function endEverySession(db: Db, userId: string, now: Date): Promise<number> {
  const sessions = await db.query(
    `update ops.user_session set revoked_at = $2 where user_id = $1 and revoked_at is null returning id`,
    [userId, now],
  );
  await db.query(
    `delete from ops.reauth_grant g using ops.user_session s where g.session_id = s.id and s.user_id = $1`,
    [userId],
  );
  await db.query(`update ops.auth_challenge set used_at = $2 where user_id = $1 and used_at is null`, [
    userId,
    now,
  ]);
  await db.query(
    `update ops.auth_email_code set superseded_at = $2
     where user_id = $1 and used_at is null and superseded_at is null`,
    [userId, now],
  );
  return sessions.length;
}

/** The job is not needed (done in the request, or the provider refused the password). */
export async function cancelSessionRevocation(db: Db, challengeId: string, now: Date): Promise<void> {
  await db.query(
    `update ops.job set status = 'cancelled', updated_at = $2 where dedupe_key = $1 and status = 'queued'`,
    [`revoke_sessions:${challengeId}`, now],
  );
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

/**
 * SEC-033 (CR-017 B3 security review; closes SEC-030 for API-003): claims one authenticator-app code entry on an
 * open sign-in, change or reset challenge BEFORE the code is sent to the identity provider. One conditional
 * `UPDATE … attempts < 5` (row lock + re-checked predicate), so parallel requests can never compare more than 5
 * app codes per challenge, whatever the RULE-066 lockout check at the start of each request saw.
 */
export async function claimAppCodeEntry(db: Db, challengeId: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update ops.auth_challenge set attempts = attempts + 1
     where id = $1 and used_at is null and expires_at > $2 and attempts < 5 returning id`,
    [challengeId, now],
  );
  return rows.length === 1;
}

/** Ends every open challenge of the person with one of these purposes. */
export async function closeOpenChallenges(
  db: Db,
  userId: string,
  now: Date,
  purposes: ChallengePurpose[],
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

/**
 * A code is bound to a sign-in or reset challenge, to a signed-in session, or (change password) to both the change
 * attempt and its session (data-model.md §2.10).
 */
export type EmailCodeBinding =
  { challengeId: string; sessionId?: undefined } | { sessionId: string; challengeId?: string };

function bindingParams(binding: EmailCodeBinding): [string | null, string | null] {
  return [binding.challengeId ?? null, binding.sessionId ?? null];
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
    accountId: string | null;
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
export async function purgeExpiredEmailCodes(
  db: Db,
  accountId: string | null,
  before: Date,
): Promise<number> {
  const rows = await db.query(
    `delete from ops.auth_email_code where account_id is not distinct from $1 and expires_at < $2 returning id`,
    [accountId, before],
  );
  return rows.length;
}

// --- Sessions (RULE-065) --------------------------------------------------------------------------------

export async function insertSession(
  db: Db,
  args: {
    accountId: string | null;
    userId: string;
    tokenHash: string;
    ipHash: string;
    userAgent: string | null;
    now: Date;
    /** CR-017 RULE-096: the session was opened with a password shorter than 8 characters. */
    passwordChangeRequired?: boolean;
  },
): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into ops.user_session
       (account_id, user_id, token_hash, ip_hash, user_agent, last_activity_at, created_at, password_change_required)
     values ($1, $2, $3, $4, $5, $6, $6, $7) returning id`,
    [
      args.accountId,
      args.userId,
      args.tokenHash,
      args.ipHash,
      args.userAgent,
      args.now,
      args.passwordChangeRequired ?? false,
    ],
  );
  return one(rows).id;
}

export interface SessionRow extends Omit<UserRow, 'totp_enabled' | 'role'> {
  /** CR-020 C1: null when the login can no longer open the session's account (`403 MEMBERSHIP_ENDED`, EC-185). */
  role: SessionUser['role'] | null;
  session_id: string;
  last_activity_at: Date;
  /** Sign-in time: the 12-hour maximum lifetime counts from here (RULE-065, CR-007 D-1). */
  created_at: Date;
  /** CR-017 RULE-096. */
  password_change_required: boolean;
  account_delete_after: Date | null;
  login_delete_after: Date | null;
}

export async function findLiveSession(db: Db, tokenHash: string): Promise<SessionRow | undefined> {
  const [row] = await db.query<SessionRow>(
    `select s.id as session_id, s.last_activity_at, s.created_at, s.password_change_required,
            u.id, s.account_id, u.email, app.open_account_role(s.user_id, s.account_id) as role,
            (select o.delete_after from app.open_account_state(s.user_id, s.account_id) o
             where o.state = 'deleting') as account_delete_after,
            case when l.state = 'deleting' then l.delete_after end as login_delete_after
     from ops.user_session s join public.app_user u on u.id = s.user_id
     join identity.login l on l.user_id = s.user_id and l.state <> 'deactivated'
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

// --- CR-020 C2: the account menu and switch (API-135, API-137) -----------------------------------------------

export interface MyAccountRow {
  account_id: string;
  account_type: 'individual' | 'organization';
  name: string | null;
  role: 'owner' | 'admin' | 'member';
  state: 'read_only' | 'active' | 'deactivated' | 'deleting';
  created_at: Date;
  can_open: boolean;
}

export async function myAccounts(db: Db, userId: string): Promise<MyAccountRow[]> {
  return db.query<MyAccountRow>(`select * from app.my_accounts($1)`, [userId]);
}

/** CR-020 C3 (API-135): the trial or plan of each account of this login. */
export interface MySubscriptionRow {
  account_id: string;
  plan_id: string;
  plan_name_en: string;
  plan_name_ar: string;
  status: 'trial' | 'active' | 'expired' | 'cancelled';
  live: boolean;
  starts_at: Date;
  ends_at: Date | null;
}

export async function mySubscriptions(db: Db, userId: string): Promise<MySubscriptionRow[]> {
  return db.query<MySubscriptionRow>(`select * from app.my_subscriptions($1)`, [userId]);
}

export async function lastAccountId(db: Db, userId: string): Promise<string | null> {
  const [row] = await db.query<{ last_account_id: string | null }>(
    `select last_account_id from identity.login where user_id = $1`,
    [userId],
  );
  return row?.last_account_id ?? null;
}

export async function setSessionAccount(
  db: Db,
  session: { sessionId: string; userId: string },
  accountId: string,
): Promise<void> {
  await db.query(`update ops.user_session set account_id = $3 where id = $1 and user_id = $2`, [
    session.sessionId,
    session.userId,
    accountId,
  ]);
  await db.query(`update identity.login set last_account_id = $2 where user_id = $1`, [
    session.userId,
    accountId,
  ]);
}

/** Events of the login itself (`identity.login_activity`): sign-up and switch, and every security event of a login
 *  that has no account to log it in (CR-020 C2b). */
export type LoginEvent =
  | 'signed_up'
  | 'account_created'
  | 'account_opened'
  | 'login_deleted'
  | 'login_restored'
  | Extract<
      ActivityEvent,
      | 'sign_in'
      | 'sign_in_failed'
      | 'lockout'
      | 'sign_out'
      | 'mfa_enrolled'
      | 'mfa_disabled'
      | 'mfa_backup_code_used'
      | 'mfa_backup_codes_created'
      | 'settings_changed'
      | 'password_changed'
      | 'password_reset'
    >;

export async function insertLoginActivity(
  db: Db,
  args: {
    userId: string;
    event: LoginEvent;
    accountId: string | null;
    meta: { ipHash: string | null; userAgent: string | null };
    now: Date;
  },
): Promise<void> {
  await db.query(
    `insert into identity.login_activity (user_id, event, account_id, ip_hash, user_agent, created_at)
     values ($1, $2, $3, $4, $5, $6)`,
    [args.userId, args.event, args.accountId, args.meta.ipHash, args.meta.userAgent, args.now],
  );
}

// --- CR-020 C2: unfinished sign-ups (API-130, API-131; `identity.signup_pending`) ----------------------------

export interface PendingSignUp {
  id: string;
  auth_user_id: string;
  email_norm: string;
  /** Null for a sign-up from an invitation (CR-020 C2b). */
  account_type: 'individual' | 'organization' | null;
  organization_name: string | null;
  ui_language: 'ar' | 'en';
  time_zone: string;
  terms_version: string;
  terms_accepted_at: Date;
  code_hash: string;
}

/** What the address is today (never told to the browser, EC-170). */
export async function signUpAddress(
  db: Db,
  emailNorm: string,
): Promise<{ loginUserId: string | null; unfinishedUserId: string | null }> {
  const [row] = await db.query<{ login_user_id: string | null; unfinished_user_id: string | null }>(
    `select login_user_id, unfinished_user_id from app.sign_up_address($1)`,
    [emailNorm],
  );
  return { loginUserId: row?.login_user_id ?? null, unfinishedUserId: row?.unfinished_user_id ?? null };
}

/** False while another request is finishing this very sign-up (W-C2b: a claimed row is never replaced). */
export async function dropPendingSignUp(
  db: Db,
  emailNorm: string,
  now: Date,
  claimStaleMs: number,
): Promise<boolean> {
  await db.query(
    `delete from identity.signup_pending where email_norm = $1 and (claimed_at is null or claimed_at <= $2)`,
    [emailNorm, new Date(now.getTime() - claimStaleMs)],
  );
  return (
    (await db.query(`select 1 from identity.signup_pending where email_norm = $1`, [emailNorm])).length === 0
  );
}

export async function insertPendingSignUp(
  db: Db,
  p: {
    emailNorm: string;
    authUserId: string;
    tokenHash: string;
    invitationTokenHash: string | null;
    uiLanguage: string;
    timeZone: string;
    termsVersion: string;
    codeHash: string;
    codeExpiresAt: Date;
    ipHash: string;
    now: Date;
    expiresAt: Date;
  },
): Promise<string> {
  const [row] = await db.query<{ id: string }>(
    `insert into identity.signup_pending
       (email_norm, auth_user_id, token_hash, account_type, ui_language, time_zone, terms_version,
        terms_accepted_at, code_hash, code_expires_at, ip_hash, created_at, expires_at, invitation_token_hash)
     values ($1, $2, $3, case when $12::text is null then 'individual' end, $4, $5, $6, $10, $7, $8, $9, $10, $11, $12)
     returning id`,
    [
      p.emailNorm,
      p.authUserId,
      p.tokenHash,
      p.uiLanguage,
      p.timeZone,
      p.termsVersion,
      p.codeHash,
      p.codeExpiresAt,
      p.ipHash,
      p.now,
      p.expiresAt,
      p.invitationTokenHash,
    ],
  );
  if (!row) throw new Error('EXPECTED_ROW');
  return row.id;
}

/** RULE-090: the entry is counted before the comparison, at most 5 per code (also for parallel requests). */
export async function claimSignUpCodeEntry(
  db: Db,
  tokenHash: string,
  now: Date,
  maxAttempts: number,
): Promise<PendingSignUp | undefined> {
  const [row] = await db.query<PendingSignUp>(
    `update identity.signup_pending set code_attempts = code_attempts + 1
     where token_hash = $1 and code_attempts < $3 and code_expires_at > $2 and expires_at > $2
     returning id, auth_user_id, email_norm, account_type, organization_name, ui_language, time_zone,
               terms_version, terms_accepted_at, code_hash`,
    [tokenHash, now, maxAttempts],
  );
  return row;
}

/** One request finishes a sign-up; a crashed one frees it after `claimStaleMs`. */
export async function claimPendingSignUp(
  db: Db,
  id: string,
  now: Date,
  claimStaleMs: number,
): Promise<boolean> {
  const rows = await db.query(
    `update identity.signup_pending set claimed_at = $2
     where id = $1 and (claimed_at is null or claimed_at <= $3) returning id`,
    [id, now, new Date(now.getTime() - claimStaleMs)],
  );
  return rows.length === 1;
}

/** The code was right but the sign-up could not be finished: the same code may be sent again. */
export async function releasePendingSignUp(db: Db, id: string): Promise<void> {
  await db.query(
    `update identity.signup_pending set claimed_at = null, code_attempts = greatest(code_attempts - 1, 0)
     where id = $1`,
    [id],
  );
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
