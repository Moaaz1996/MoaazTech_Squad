import type { Db } from '@/lib/db/types';

import type { StaffPermission, StaffRole } from './types';

/** SQL of the platform team and its audit log (ADR-027): schema `platform`, login connection (`msq_global`). */
export interface TeamRow {
  /** Null for an invitation that is not set up yet. */
  staff_id: string | null;
  email: string;
  role: StaffRole;
  permissions: StaffPermission[];
  app_enrolled_at: Date | null;
  added_at: Date;
  /** Until when the last set-up link, or the set-up that was started with it, can be finished. */
  link_expires_at: Date | null;
}

const LINK_END = `case when i.used_at is null then i.expires_at else i.attempt_expires_at end`;
const OPEN = `i.completed_at is null and i.superseded_at is null`;

/** The platform owner first, then the sub-admins, then who was invited and has not finished the set-up. */
export function team(db: Db): Promise<TeamRow[]> {
  return db.query<TeamRow>(
    `select s.id as staff_id, s.email_norm as email, s.role, s.permissions, s.app_enrolled_at, s.created_at as added_at,
            (select max(${LINK_END}) from platform.staff_invitation i where i.staff_id = s.id and ${OPEN}) as link_expires_at
     from platform.staff s where s.state = 'active'
     union all
     select null, i.email_norm, i.role, i.permissions, null, i.created_at, ${LINK_END}
     from platform.staff_invitation i
     where i.purpose = 'invitation' and ${OPEN}
       and not exists (select 1 from platform.staff s where s.email_norm = i.email_norm and s.state = 'active')
     order by 1 nulls last, 6`,
  );
}

/** An active staff member of any role, locked for the change. */
export async function lockMember(
  db: Db,
  staffId: string,
): Promise<
  | {
      id: string;
      email_norm: string;
      role: StaffRole;
      permissions: StaffPermission[];
      app_enrolled_at: Date | null;
    }
  | undefined
> {
  const [row] = await db.query<{
    id: string;
    email_norm: string;
    role: StaffRole;
    permissions: StaffPermission[];
    app_enrolled_at: Date | null;
  }>(
    `select id, email_norm, role, permissions, app_enrolled_at from platform.staff
     where id = $1 and state = 'active' for update`,
    [staffId],
  );
  return row;
}

export async function isActiveEmail(db: Db, email: string): Promise<boolean> {
  const rows = await db.query(`select 1 from platform.staff where email_norm = $1 and state = 'active'`, [
    email,
  ]);
  return rows.length > 0;
}

/** Earlier links stop working, and so does a set-up that one of them already started. */
export async function closeLinks(db: Db, email: string, now: Date): Promise<void> {
  await db.query(
    `update platform.staff_invitation i set superseded_at = $2 where i.email_norm = $1 and ${OPEN}`,
    [email, now],
  );
}

export interface NewLink {
  email: string;
  tokenHash: string;
  now: Date;
  expiresAt: Date;
  createdBy: string;
  /** An invitation, or the new set-up of an existing person. */
  for: { role: StaffRole; permissions: readonly StaffPermission[] } | { staffId: string };
}

export async function insertLink(db: Db, l: NewLink): Promise<void> {
  const invited = 'role' in l.for ? l.for : null;
  await db.query(
    `insert into platform.staff_invitation
       (email_norm, purpose, staff_id, role, permissions, token_hash, created_by, created_at, expires_at)
     values ($1, $2, $3, $4, $5::text[], $6, $7, $8, $9)`,
    [
      l.email,
      invited ? 'invitation' : 'reenrol',
      'staffId' in l.for ? l.for.staffId : null,
      invited?.role ?? null,
      invited?.permissions ?? null,
      l.tokenHash,
      l.createdBy,
      l.now,
      l.expiresAt,
    ],
  );
}

/** The database signs the person out everywhere when the role or the permissions differ (trigger `staff_changed`). */
export async function changeMember(
  db: Db,
  staffId: string,
  role: StaffRole,
  permissions: readonly StaffPermission[],
): Promise<void> {
  await db.query(`update platform.staff set role = $2, permissions = $3::text[] where id = $1`, [
    staffId,
    role,
    permissions,
  ]);
}

/** Password, app, codes and sessions go with it (trigger `staff_changed`); the row stays for the audit log. */
export async function removeMember(db: Db, staffId: string): Promise<void> {
  await db.query(`update platform.staff set state = 'removed' where id = $1`, [staffId]);
}

// --- Audit log (RULE-117, API-184) -----------------------------------------------------------------------------

export interface AuditFilter {
  actor?: string;
  accountId?: string;
  action?: string;
  outcome?: 'done' | 'refused';
  from?: string;
  to?: string;
}
export interface AuditRow {
  id: string;
  at: Date;
  /** `at` with its microseconds, for the cursor. */
  position: string;
  actor_staff_id: string | null;
  actor_role: StaffRole | null;
  actor_email: string | null;
  action: string;
  outcome: 'done' | 'refused';
  region: string | null;
  target_account_id: string | null;
  target_id: string | null;
  target_email: string | null;
  reason: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

const AUDIT_MATCHES = `($1::uuid is null or a.actor_staff_id = $1)
       and ($2::uuid is null or a.target_account_id = $2)
       and ($3::text is null or a.action = $3)
       and ($4::text is null or a.outcome = $4)
       and ($5::timestamptz is null or a.at >= $5)
       and ($6::timestamptz is null or a.at < $6)`;
const matching = (f: AuditFilter) => [
  f.actor ?? null,
  f.accountId ?? null,
  f.action ?? null,
  f.outcome ?? null,
  f.from ?? null,
  f.to ?? null,
];

export async function countAuditEntries(db: Db, f: AuditFilter): Promise<number> {
  const [row] = await db.query<{ n: number }>(
    `select count(*)::int as n from platform.staff_audit a where ${AUDIT_MATCHES}`,
    matching(f),
  );
  return row?.n ?? 0;
}

/** Newest first. */
export function auditEntries(
  db: Db,
  f: AuditFilter & { after: { at: string; id: string } | null; limit: number; offset: number },
): Promise<AuditRow[]> {
  return db.query<AuditRow>(
    `select a.id, a.at, a.at::text as position, a.actor_staff_id, a.actor_role, s.email_norm as actor_email, a.action,
            a.outcome, a.region, a.target_account_id, coalesce(a.target_staff_id, a.target_user_id) as target_id,
            t.email_norm as target_email, a.reason, a.before, a.after
     from platform.staff_audit a
     left join platform.staff s on s.id = a.actor_staff_id
     left join platform.staff t on t.id = a.target_staff_id
     where ${AUDIT_MATCHES}
       and ($7::timestamptz is null or (a.at, a.id) < ($7, $8::uuid))
     order by a.at desc, a.id desc
     limit $9 offset $10`,
    [...matching(f), f.after?.at ?? null, f.after?.id ?? null, f.limit, f.offset],
  );
}

/** Everybody who has an entry, also people who were removed. */
export function auditActors(db: Db): Promise<{ id: string; email: string }[]> {
  return db.query<{ id: string; email: string }>(
    `select s.id, s.email_norm as email from platform.staff s order by s.email_norm`,
  );
}
