import type { Sealed } from '@/lib/crypto/envelope';
import { jsonParam, one, toBuffer, toNumber, type Db } from '@/lib/db/types';

import type { StaffAuditAction, StaffPermission, StaffRole } from './types';

/**
 * SQL of the staff sign-in (ADR-042): schema `platform`, login connection (`msq_global`). Nothing here reads
 * `identity.login`, `auth.users` or any customer table.
 */
export interface StaffRow {
  id: string;
  email_norm: string;
  role: StaffRole;
  permissions: StaffPermission[];
  app_enrolled_at: Date | null;
}
const STAFF = 's.id, s.email_norm, s.role, s.permissions, s.app_enrolled_at';

export interface StaffWithPassword extends StaffRow {
  password_hash: string;
  pepper_version: number;
}

/** An active staff member who has a password. */
export async function activeStaff(
  db: Db,
  by: { email: string } | { id: string },
): Promise<StaffWithPassword | undefined> {
  const [column, value] = 'email' in by ? ['email_norm', by.email] : ['id', by.id];
  const [row] = await db.query<StaffWithPassword>(
    `select ${STAFF}, c.password_hash, c.pepper_version
     from platform.staff s join platform.staff_credential c on c.staff_id = s.id
     where s.${column} = $1 and s.state = 'active'`,
    [value],
  );
  return row;
}

export async function savePassword(
  db: Db,
  staffId: string,
  hash: string,
  pepperVersion: number,
  now: Date,
): Promise<void> {
  await db.query(
    `insert into platform.staff_credential (staff_id, password_hash, pepper_version, password_changed_at)
     values ($1, $2, $3, $4)
     on conflict (staff_id) do update set password_hash = excluded.password_hash, updated_at = now(),
       pepper_version = excluded.pepper_version, password_changed_at = excluded.password_changed_at`,
    [staffId, hash, pepperVersion, now],
  );
}

/** The same password under today's parameters; does nothing when the password was changed meanwhile. */
export async function replaceHash(
  db: Db,
  staffId: string,
  oldHash: string,
  hash: string,
  pepperVersion: number,
): Promise<void> {
  await db.query(
    `update platform.staff_credential set password_hash = $3, pepper_version = $4, updated_at = now()
     where staff_id = $1 and password_hash = $2`,
    [staffId, oldHash, hash, pepperVersion],
  );
}

// --- Lockout (ADR-042 §4) ----------------------------------------------------------------------------------

/**
 * Counts a try before it is checked, so parallel guesses cannot slip past the limit. Returns the number of tries in the
 * running window with this one, or null while the address is locked.
 */
export async function countTry(
  db: Db,
  key: string,
  now: Date,
  windowSeconds: number,
): Promise<number | null> {
  const [row] = await db.query<{ failures: number }>(
    `insert into platform.staff_lockout as l (email_key, failures, window_start) values ($1, 1, $2)
     on conflict (email_key) do update set
       failures = case when l.window_start <= $2::timestamptz - make_interval(secs => $3) then 1 else l.failures + 1 end,
       window_start = case when l.window_start <= $2::timestamptz - make_interval(secs => $3) then $2 else l.window_start end,
       locked_until = null
     where l.locked_until is null or l.locked_until <= $2
     returning failures`,
    [key, now, windowSeconds],
  );
  return row?.failures ?? null;
}

/** The try was right, but the sign-in is not finished yet: it no longer counts; earlier failures still do. */
export async function takeBackTry(db: Db, key: string): Promise<void> {
  await db.query(
    `update platform.staff_lockout set failures = greatest(failures - 1, 0) where email_key = $1`,
    [key],
  );
}

export async function lock(db: Db, key: string, until: Date): Promise<boolean> {
  const rows = await db.query(
    `update platform.staff_lockout set locked_until = $2, failures = 0
     where email_key = $1 and locked_until is null returning email_key`,
    [key, until],
  );
  return rows.length > 0;
}

export async function clearTries(db: Db, key: string): Promise<void> {
  await db.query(`delete from platform.staff_lockout where email_key = $1`, [key]);
}

// --- Sign-in challenge ---------------------------------------------------------------------------------------

export async function createChallenge(
  db: Db,
  staffId: string,
  tokenHash: string,
  now: Date,
  expiresAt: Date,
): Promise<void> {
  await db.query(
    `insert into platform.staff_challenge (token_hash, staff_id, created_at, expires_at) values ($1, $2, $3, $4)`,
    [tokenHash, staffId, now, expiresAt],
  );
}

export async function openChallenge(
  db: Db,
  tokenHash: string,
  now: Date,
): Promise<{ id: string; staff_id: string } | undefined> {
  const [row] = await db.query<{ id: string; staff_id: string }>(
    `select id, staff_id from platform.staff_challenge
     where token_hash = $1 and used_at is null and expires_at > $2`,
    [tokenHash, now],
  );
  return row;
}

export async function useChallenge(db: Db, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update platform.staff_challenge set used_at = $2 where id = $1 and used_at is null returning id`,
    [id, now],
  );
  return rows.length > 0;
}

// --- Sessions (ADR-038 §3) -------------------------------------------------------------------------------------

export interface NewSessionRow {
  staffId: string;
  tokenHash: string;
  enrolmentOnly: boolean;
  withBackupCode: boolean;
  now: Date;
  expiresAt: Date;
  ipHash: string;
  userAgent: string | null;
}

export async function createSession(db: Db, s: NewSessionRow): Promise<string> {
  return one(
    await db.query<{ id: string }>(
      `insert into platform.staff_session
         (staff_id, token_hash, enrolment_only, with_backup_code, created_at, last_activity_at, expires_at, ip_hash, user_agent)
       values ($1, $2, $3, $4, $5, $5, $6, $7, $8) returning id`,
      [s.staffId, s.tokenHash, s.enrolmentOnly, s.withBackupCode, s.now, s.expiresAt, s.ipHash, s.userAgent],
    ),
  ).id;
}

export interface SessionRow extends StaffRow {
  session_id: string;
  enrolment_only: boolean;
  with_backup_code: boolean;
  last_activity_at: Date;
  expires_at: Date;
}

/** A session that was not revoked, of an active staff member; a normal one only with an enrolled app (RULE-134). */
export async function sessionByToken(db: Db, tokenHash: string): Promise<SessionRow | undefined> {
  const [row] = await db.query<SessionRow>(
    `select ${STAFF}, x.id as session_id, x.enrolment_only, x.with_backup_code, x.last_activity_at, x.expires_at
     from platform.staff_session x join platform.staff s on s.id = x.staff_id
     where x.token_hash = $1 and x.revoked_at is null and s.state = 'active'
       and (x.enrolment_only or s.app_enrolled_at is not null)`,
    [tokenHash],
  );
  return row;
}

export async function touchSession(db: Db, id: string, now: Date): Promise<void> {
  await db.query(`update platform.staff_session set last_activity_at = $2 where id = $1`, [id, now]);
}

export async function revokeSession(db: Db, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update platform.staff_session set revoked_at = $2 where id = $1 and revoked_at is null returning id`,
    [id, now],
  );
  return rows.length > 0;
}

export async function revokeStaffSessions(
  db: Db,
  staffId: string,
  now: Date,
  except?: string,
): Promise<void> {
  await db.query(
    `update platform.staff_session set revoked_at = $2
     where staff_id = $1 and revoked_at is null and id is distinct from $3::uuid`,
    [staffId, now, except ?? null],
  );
}

export async function setReauth(
  db: Db,
  sessionId: string,
  tokenHash: string,
  expiresAt: Date,
): Promise<void> {
  await db.query(
    `update platform.staff_session set reauth_token_hash = $2, reauth_expires_at = $3 where id = $1 and revoked_at is null`,
    [sessionId, tokenHash, expiresAt],
  );
}

export async function hasReauth(db: Db, sessionId: string, tokenHash: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `select 1 from platform.staff_session
     where id = $1 and reauth_token_hash = $2 and reauth_expires_at > $3 and revoked_at is null`,
    [sessionId, tokenHash, now],
  );
  return rows.length > 0;
}

// --- Authenticator app (ADR-042 §3) ----------------------------------------------------------------------------

export interface FactorRow {
  id: string;
  sealed: Sealed;
}

function toFactor(row: Record<string, unknown>): FactorRow {
  return {
    id: row.id as string,
    sealed: {
      ciphertext: toBuffer(row.ciphertext),
      iv: toBuffer(row.iv),
      wrappedDek: toBuffer(row.wrapped_dek),
      kekVersion: toNumber(row.kek_version),
    },
  };
}
const FACTOR = 'id, ciphertext, iv, wrapped_dek, kek_version';

export async function verifiedFactor(db: Db, staffId: string): Promise<FactorRow | undefined> {
  const [row] = await db.query(
    `select ${FACTOR} from platform.staff_totp_factor where staff_id = $1 and verified_at is not null`,
    [staffId],
  );
  return row && toFactor(row);
}

/** Every code once: of two requests with the same code only one moves the step forward. */
export async function useStep(db: Db, factorId: string, step: number): Promise<boolean> {
  const rows = await db.query(
    `update platform.staff_totp_factor set last_used_step = $2
     where id = $1 and (last_used_step is null or last_used_step < $2) returning id`,
    [factorId, step],
  );
  return rows.length > 0;
}

/** The staff row locked for the transaction: enrolments and new code sets of one person run one after the other. */
export async function lockStaff(db: Db, staffId: string): Promise<StaffRow | undefined> {
  const [row] = await db.query<StaffRow>(
    `select ${STAFF} from platform.staff s where s.id = $1 and s.state = 'active' for update`,
    [staffId],
  );
  return row;
}

export async function startFactor(
  db: Db,
  staffId: string,
  id: string,
  sealed: Sealed,
  now: Date,
): Promise<void> {
  await db.query(`delete from platform.staff_totp_factor where staff_id = $1 and verified_at is null`, [
    staffId,
  ]);
  await db.query(
    `insert into platform.staff_totp_factor (id, staff_id, ciphertext, iv, wrapped_dek, kek_version, created_at)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [id, staffId, sealed.ciphertext, sealed.iv, sealed.wrappedDek, sealed.kekVersion, now],
  );
}

/** The factor that waits for its first code; the try is counted before the code is checked (five at most). */
export async function tryPendingFactor(
  db: Db,
  staffId: string,
  id: string,
  notBefore: Date,
): Promise<FactorRow | undefined> {
  const [row] = await db.query(
    `update platform.staff_totp_factor set failed_attempts = failed_attempts + 1
     where id = $1 and staff_id = $2 and verified_at is null and created_at > $3 and failed_attempts < 5
     returning ${FACTOR}`,
    [id, staffId, notBefore],
  );
  return row && toFactor(row);
}

/** The new factor becomes the only one. */
export async function confirmFactor(
  db: Db,
  staffId: string,
  id: string,
  step: number,
  now: Date,
): Promise<boolean> {
  await db.query(`delete from platform.staff_totp_factor where staff_id = $1 and id <> $2`, [staffId, id]);
  const rows = await db.query(
    `update platform.staff_totp_factor set verified_at = $3, last_used_step = $4
     where id = $1 and staff_id = $2 and verified_at is null returning id`,
    [id, staffId, now, step],
  );
  return rows.length > 0;
}

export async function deleteFactors(db: Db, staffId: string): Promise<void> {
  await db.query(`delete from platform.staff_totp_factor where staff_id = $1`, [staffId]);
}

export async function setAppEnrolled(db: Db, staffId: string, at: Date | null): Promise<void> {
  await db.query(`update platform.staff set app_enrolled_at = $2 where id = $1`, [staffId, at]);
}

// --- Backup codes (RULE-136) -------------------------------------------------------------------------------------

export async function replaceBackupCodes(
  db: Db,
  staffId: string,
  setId: string,
  hashes: readonly string[],
  now: Date,
): Promise<void> {
  await deleteBackupCodes(db, staffId);
  await db.query(
    `insert into platform.staff_backup_code (staff_id, set_id, code_hash, created_at)
     select $1, $2, h, $4 from unnest($3::text[]) as h`,
    [staffId, setId, hashes, now],
  );
}

export async function deleteBackupCodes(db: Db, staffId: string): Promise<void> {
  await db.query(`delete from platform.staff_backup_code where staff_id = $1`, [staffId]);
}

/** Single use, also for two requests at the same moment. */
export async function useBackupCode(
  db: Db,
  staffId: string,
  hashes: readonly string[],
  now: Date,
): Promise<boolean> {
  const rows = await db.query(
    `update platform.staff_backup_code set used_at = $3
     where staff_id = $1 and code_hash = any ($2::text[]) and used_at is null returning id`,
    [staffId, hashes, now],
  );
  return rows.length > 0;
}

export async function backupCodeStatus(
  db: Db,
  staffId: string,
): Promise<{ remaining: number; created_at: Date | null }> {
  return one(
    await db.query<{ remaining: number; created_at: Date | null }>(
      `select (count(*) filter (where used_at is null))::int as remaining, max(created_at) as created_at
       from platform.staff_backup_code where staff_id = $1`,
      [staffId],
    ),
  );
}

// --- Set-up link (ADR-038 §3a) -------------------------------------------------------------------------------------

export interface SetupLinkRow {
  id: string;
  email_norm: string;
}

const OPEN_LINK = `token_hash = $1 and used_at is null and superseded_at is null and expires_at > $2`;

export async function openLink(db: Db, tokenHash: string, now: Date): Promise<SetupLinkRow | undefined> {
  const [row] = await db.query<SetupLinkRow>(
    `select id, email_norm from platform.staff_invitation where ${OPEN_LINK}`,
    [tokenHash, now],
  );
  return row;
}

export interface AttemptStart {
  attemptTokenHash: string;
  attemptExpiresAt: Date;
  newPasswordHmac: string;
  codeHash: string;
  codeExpiresAt: Date;
}

/** The link is used up; the attempt opens with the first code. */
export async function consumeLink(
  db: Db,
  tokenHash: string,
  now: Date,
  a: AttemptStart,
): Promise<SetupLinkRow | undefined> {
  const [row] = await db.query<SetupLinkRow>(
    `update platform.staff_invitation set used_at = $2, attempt_token_hash = $3, attempt_expires_at = $4,
       new_password_hmac = $5, code_hash = $6, code_expires_at = $7, code_sent_at = $2, codes_sent = 1, code_attempts = 0
     where ${OPEN_LINK} returning id, email_norm`,
    [tokenHash, now, a.attemptTokenHash, a.attemptExpiresAt, a.newPasswordHmac, a.codeHash, a.codeExpiresAt],
  );
  return row;
}

/** The code could not be e-mailed: the link can be tried again (unless a newer one replaced it meanwhile). */
export async function releaseLink(db: Db, id: string): Promise<void> {
  await db.query(
    `update platform.staff_invitation set used_at = null, attempt_token_hash = null, attempt_expires_at = null,
       new_password_hmac = null, code_hash = null, code_expires_at = null, code_sent_at = null, codes_sent = 0
     where id = $1 and completed_at is null and superseded_at is null`,
    [id],
  );
}

const OPEN_ATTEMPT = `attempt_token_hash = $1 and attempt_expires_at > $2 and completed_at is null
  and superseded_at is null and code_attempts < 5`;

export interface AttemptRow extends SetupLinkRow {
  code_expires_at: Date;
  code_sent_at: Date;
  codes_sent: number;
}

export async function openAttempt(db: Db, tokenHash: string, now: Date): Promise<AttemptRow | undefined> {
  const [row] = await db.query<AttemptRow>(
    `select id, email_norm, code_expires_at, code_sent_at, codes_sent from platform.staff_invitation
     where ${OPEN_ATTEMPT}`,
    [tokenHash, now],
  );
  return row;
}

/** A new code takes the place of the earlier one: a minute after it, five in all (RULE-090). */
export async function replaceCode(
  db: Db,
  id: string,
  codeHash: string,
  now: Date,
  expiresAt: Date,
): Promise<boolean> {
  const rows = await db.query(
    `update platform.staff_invitation set code_hash = $2, code_sent_at = $3, code_expires_at = $4,
       codes_sent = codes_sent + 1
     where id = $1 and codes_sent < 5 and code_sent_at <= $3::timestamptz - interval '60 seconds' returning id`,
    [id, codeHash, now, expiresAt],
  );
  return rows.length > 0;
}

export interface CodeTryRow extends SetupLinkRow {
  purpose: 'invitation' | 'reenrol';
  staff_id: string | null;
  role: StaffRole | null;
  permissions: StaffPermission[] | null;
  new_password_hmac: string;
  code_hash: string;
  code_valid: boolean;
}

/** The try is counted before the code is compared. */
export async function tryCode(db: Db, tokenHash: string, now: Date): Promise<CodeTryRow | undefined> {
  const [row] = await db.query<CodeTryRow>(
    `update platform.staff_invitation set code_attempts = code_attempts + 1
     where ${OPEN_ATTEMPT}
     returning id, email_norm, purpose, staff_id, role, permissions, new_password_hmac, code_hash,
       code_expires_at > $2 as code_valid`,
    [tokenHash, now],
  );
  return row;
}

export async function completeAttempt(db: Db, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update platform.staff_invitation set completed_at = $2, code_hash = null, new_password_hmac = null
     where id = $1 and completed_at is null and superseded_at is null returning id`,
    [id, now],
  );
  return rows.length > 0;
}

/** A new staff member (purpose `invitation`), or a removed one who is invited again. Nothing for an active one. */
export async function createStaff(
  db: Db,
  email: string,
  role: StaffRole,
  permissions: readonly StaffPermission[],
): Promise<string | undefined> {
  const [row] = await db.query<{ id: string }>(
    `insert into platform.staff as s (email_norm, role, permissions) values ($1, $2, $3::text[])
     on conflict (email_norm) do update set role = excluded.role, permissions = excluded.permissions, state = 'active',
       app_enrolled_at = null
     where s.state = 'removed' returning id`,
    [email, role, permissions],
  );
  return row?.id;
}

// --- Audit (RULE-117) -------------------------------------------------------------------------------------------------

export interface AuditEntry {
  action: StaffAuditAction;
  outcome?: 'done' | 'refused';
  actor?: { id: string; role: StaffRole };
  targetStaffId?: string;
  /** Ids and metadata only (RULE-117). */
  before?: Record<string, string | number | boolean | readonly string[]>;
  after?: Record<string, string | number | boolean | readonly string[]>;
  reason?: string;
  requestId?: string;
}

export async function audit(db: Db, now: Date, e: AuditEntry): Promise<void> {
  await db.query(
    `insert into platform.staff_audit (at, actor_staff_id, actor_role, action, outcome, region, target_staff_id, before,
       after, reason, request_id)
     values ($1, $2, $3, $4, $5, 'eu', $6, $7::jsonb, $8::jsonb, $9, $10)`,
    [
      now,
      e.actor?.id ?? null,
      e.actor?.role ?? null,
      e.action,
      e.outcome ?? 'done',
      e.targetStaffId ?? null,
      e.before ? jsonParam(e.before) : null,
      e.after ? jsonParam(e.after) : null,
      e.reason ?? null,
      e.requestId ?? null,
    ],
  );
}

// --- Forgotten password (API-224, API-225) --------------------------------------------------------------------------

/** Is this address locked now? Reading it counts nothing. */
export async function isLocked(db: Db, key: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `select 1 from platform.staff_lockout where email_key = $1 and locked_until > $2`,
    [key, now],
  );
  return rows.length > 0;
}

/** RULE-090: how many reset codes this person got. */
export async function resetsSent(
  db: Db,
  staffId: string,
  now: Date,
): Promise<{ last_minute: number; last_hour: number }> {
  return one(
    await db.query<{ last_minute: number; last_hour: number }>(
      `select (count(*) filter (where created_at > $2::timestamptz - interval '60 seconds'))::int as last_minute,
              count(*)::int as last_hour
       from platform.staff_password_reset where staff_id = $1 and created_at > $2::timestamptz - interval '60 minutes'`,
      [staffId, now],
    ),
  );
}

/** One open reset for each person: a new one ends the earlier one. */
export async function createReset(
  db: Db,
  r: { id: string; staffId: string; tokenHash: string; codeHash: string; now: Date; expiresAt: Date },
): Promise<void> {
  await db.query(
    `update platform.staff_password_reset set superseded_at = $2
     where staff_id = $1 and used_at is null and superseded_at is null`,
    [r.staffId, r.now],
  );
  await db.query(
    `insert into platform.staff_password_reset (id, staff_id, token_hash, code_hash, created_at, expires_at)
     values ($1, $2, $3, $4, $5, $6)`,
    [r.id, r.staffId, r.tokenHash, r.codeHash, r.now, r.expiresAt],
  );
}

/** The code that was sent already goes on with the token of the newest request. */
export async function moveReset(db: Db, staffId: string, tokenHash: string): Promise<void> {
  await db.query(
    `update platform.staff_password_reset set token_hash = $2
     where staff_id = $1 and used_at is null and superseded_at is null`,
    [staffId, tokenHash],
  );
}

/** Counts the attempt before the codes are compared: five for each reset, also for requests at the same time. */
export async function tryReset(
  db: Db,
  tokenHash: string,
  now: Date,
): Promise<{ id: string; staff_id: string; code_hash: string } | undefined> {
  const [row] = await db.query<{ id: string; staff_id: string; code_hash: string }>(
    `update platform.staff_password_reset set attempts = attempts + 1
     where token_hash = $1 and used_at is null and superseded_at is null and expires_at > $2 and attempts < 5
     returning id, staff_id, code_hash`,
    [tokenHash, now],
  );
  return row;
}

export async function useReset(db: Db, id: string, now: Date): Promise<boolean> {
  const rows = await db.query(
    `update platform.staff_password_reset set used_at = $2 where id = $1 and used_at is null returning id`,
    [id, now],
  );
  return rows.length > 0;
}
