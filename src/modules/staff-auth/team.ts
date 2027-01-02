import { z } from 'zod';

import { randomToken, sha256Hex } from '@/lib/crypto/hash';
import { sqlState, type Db, type GlobalDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { decodeCursor, encodeCursor, numberedPage } from '@/lib/pagination';
import type { Clock } from '@/lib/time/clock';
import { maskEmail } from '@/modules/auth';

import * as authRepo from './repo';
import type { AuditListQuery, StaffCreate, StaffPatch } from './schemas';
import type { StaffAuthService } from './service';
import * as repo from './team-repo';
import {
  ROLE_PERMISSIONS,
  STAFF_PERMISSIONS,
  type StaffPermission,
  type StaffRequestMeta,
  type StaffUser,
} from './types';

/** ADR-038 §3a (P). */
const SETUP_LINK_MS = 24 * 60 * 60 * 1000;

export interface StaffLinkMail {
  to: string;
  kind: 'invited' | 'appReset';
  /** Part of the one-time address; never logged and never answered to a browser. */
  token: string;
  locale: StaffRequestMeta['locale'];
}

export interface StaffTeamDeps {
  db: GlobalDb;
  clock: Clock;
  staffAuth: Pick<StaffAuthService, 'assertRecentReauth'>;
  /** False when the link could not be handed to the mail provider. */
  sendLink: (mail: StaffLinkMail) => Promise<boolean>;
}

const iso = (date: Date | null) => (date ? new Date(date).toISOString() : null);

function memberOf(row: repo.TeamRow) {
  return {
    staffId: row.staff_id,
    email: row.email,
    status:
      row.staff_id === null
        ? ('invited' as const)
        : row.app_enrolled_at
          ? ('active' as const)
          : ('app_pending' as const),
    setupLinkExpiresAt: iso(row.link_expires_at),
    role: row.role,
    permissions: row.permissions,
    addedAt: new Date(row.added_at).toISOString(),
  };
}
export type StaffMember = ReturnType<typeof memberOf>;

function reasonOf(text: string | undefined): string {
  const reason = text?.trim() ?? '';
  if (!reason) throw new AppError('REASON_REQUIRED');
  return reason;
}

/** One order for the same permissions, so the audit log compares like with like. */
const inOrder = (permissions: readonly StaffPermission[]) =>
  STAFF_PERMISSIONS.filter((p) => permissions.includes(p));

const auditPosition = z.object({ at: z.string().max(40), id: z.uuid() });

/**
 * CR-020 C3 (US-117, US-131; ADR-027, ADR-038 §3a; RULE-115, RULE-117, RULE-134): the platform owner adds, changes and removes
 * sub-admins, and reads what the staff did. The routes let only the platform owner in; the database protects his own row.
 */
export class StaffTeamService {
  constructor(private readonly deps: StaffTeamDeps) {}

  /** API-180. */
  async list(): Promise<{ items: StaffMember[] }> {
    return { items: (await repo.team(this.deps.db)).map(memberOf) };
  }

  /** API-181: a one-time set-up link by e-mail. Again for the same address: the earlier link stops working. */
  async invite(
    user: StaffUser,
    input: StaffCreate,
    reauthToken: string | null,
    meta: StaffRequestMeta,
  ): Promise<StaffMember> {
    const { db, clock, staffAuth } = this.deps;
    await staffAuth.assertRecentReauth(user, reauthToken);
    const reason = reasonOf(input.reason);
    const email = input.email.trim().toLowerCase();
    const { role } = input;
    const permissions = inOrder(input.permissions ?? ROLE_PERMISSIONS[role]);
    const now = clock.now();
    await db
      .transaction(async (tx) => {
        if (await repo.isActiveEmail(tx, email)) throw new AppError('CONFLICT');
        await authRepo.audit(tx, now, {
          action: 'staff.invite',
          actor: { id: user.staffId, role: user.role },
          after: { email: maskEmail(email), role, permissions },
          reason,
          requestId: meta.requestId,
        });
        await this.newLink(tx, user, email, 'invited', { role, permissions }, now, meta);
      })
      .catch((error: unknown) => {
        // Two invitations of one address at the same moment.
        throw sqlState(error) === '23505' ? new AppError('CONFLICT') : error;
      });
    const member = (await this.list()).items.find((m) => m.email === email);
    if (!member) throw new AppError('CONFLICT');
    return member;
  }

  /** API-182: another role gives its usual permissions unless they are named. The person is signed out everywhere. */
  async change(
    user: StaffUser,
    staffId: string,
    input: StaffPatch,
    reauthToken: string | null,
    meta: StaffRequestMeta,
  ): Promise<StaffMember> {
    await this.deps.staffAuth.assertRecentReauth(user, reauthToken);
    const reason = reasonOf(input.reason);
    const now = this.deps.clock.now();
    await this.deps.db.transaction(async (tx) => {
      const member = await this.subAdmin(tx, staffId);
      const role = input.role ?? member.role;
      const permissions = inOrder(
        input.permissions ??
          (input.role && input.role !== member.role ? ROLE_PERMISSIONS[input.role] : member.permissions),
      );
      const before = { role: member.role, permissions: inOrder(member.permissions) };
      const after = { role, permissions };
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      await repo.changeMember(tx, staffId, role, permissions);
      await this.write(tx, now, 'staff.change', user, staffId, { before, after, reason }, meta);
    });
    return this.member(staffId);
  }

  /** API-183: password, app, codes and sessions are gone at once; open links stop working. */
  async remove(
    user: StaffUser,
    staffId: string,
    reasonText: string | undefined,
    meta: StaffRequestMeta,
  ): Promise<void> {
    const reason = reasonOf(reasonText);
    const now = this.deps.clock.now();
    await this.deps.db.transaction(async (tx) => {
      const member = await this.subAdmin(tx, staffId);
      await repo.closeLinks(tx, member.email_norm, now);
      await repo.removeMember(tx, staffId);
      const before = { role: member.role, permissions: inOrder(member.permissions) };
      await this.write(tx, now, 'staff.remove', user, staffId, { before, reason }, meta);
    });
  }

  /** API-218: the app and the backup codes are gone, every session ends, and a new set-up link is e-mailed. */
  async resetApp(
    user: StaffUser,
    staffId: string,
    reasonText: string | undefined,
    reauthToken: string | null,
    meta: StaffRequestMeta,
  ): Promise<StaffMember> {
    await this.deps.staffAuth.assertRecentReauth(user, reauthToken);
    const reason = reasonOf(reasonText);
    const now = this.deps.clock.now();
    await this.deps.db.transaction(async (tx) => {
      const member = await this.subAdmin(tx, staffId);
      await authRepo.deleteFactors(tx, staffId);
      await authRepo.deleteBackupCodes(tx, staffId);
      await authRepo.setAppEnrolled(tx, staffId, null);
      await authRepo.revokeStaffSessions(tx, staffId, now);
      await this.write(tx, now, 'staff.app_reset', user, staffId, { reason }, meta);
      await this.newLink(tx, user, member.email_norm, 'appReset', { staffId }, now, meta);
    });
    return this.member(staffId);
  }

  /** API-184: newest first. */
  async audit(query: AuditListQuery) {
    const { cursor, page: wanted, limit, ...filter } = query;
    let after: { at: string; id: string } | null = null;
    if (cursor !== undefined) {
      const parsed = auditPosition.safeParse(decodeCursor(cursor));
      if (!parsed.success || Number.isNaN(Date.parse(parsed.data.at.slice(0, 19).replace(' ', 'T'))))
        throw new AppError('VALIDATION_FAILED', {
          fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }],
        });
      after = parsed.data;
    }
    const { offset, paged } = await numberedPage({ page: wanted, cursor, limit }, () =>
      repo.countAuditEntries(this.deps.db, filter),
    );
    const rows = await repo.auditEntries(this.deps.db, { ...filter, after, limit: limit + 1, offset });
    const page = rows.slice(0, limit);
    const last = rows.length > limit ? page.at(-1) : undefined;
    return {
      items: page.map((r) => ({
        id: r.id,
        at: new Date(r.at).toISOString(),
        actorUserId: r.actor_staff_id,
        actorRole: r.actor_role ?? undefined,
        actorEmail: r.actor_email,
        action: r.action,
        outcome: r.outcome,
        accountId: r.target_account_id,
        region: r.region,
        targetId: r.target_id,
        targetEmail: r.target_email,
        reason: r.reason,
        before: r.before,
        after: r.after,
      })),
      nextCursor: last ? encodeCursor({ at: last.position, id: last.id }) : null,
      ...paged,
    };
  }

  /** For the filter of the page. */
  auditActors(): Promise<{ id: string; email: string }[]> {
    return repo.auditActors(this.deps.db);
  }

  // --- Helpers --------------------------------------------------------------------------------------------------

  private async subAdmin(tx: Db, staffId: string) {
    const member = await repo.lockMember(tx, staffId);
    if (!member) throw new AppError('NOT_FOUND');
    if (member.role === 'platform_owner') throw new AppError('PLATFORM_OWNER_PROTECTED');
    return member;
  }

  private async member(staffId: string): Promise<StaffMember> {
    const member = (await this.list()).items.find((m) => m.staffId === staffId);
    if (!member) throw new AppError('NOT_FOUND');
    return member;
  }

  private write(
    tx: Db,
    now: Date,
    action: 'staff.change' | 'staff.remove' | 'staff.app_reset',
    user: StaffUser,
    targetStaffId: string,
    what: Pick<authRepo.AuditEntry, 'before' | 'after' | 'reason'>,
    { requestId }: StaffRequestMeta,
  ): Promise<void> {
    const actor = { id: user.staffId, role: user.role };
    return authRepo.audit(tx, now, { action, actor, targetStaffId, ...what, requestId });
  }

  /** The last step of its transaction: when the e-mail cannot be sent, nothing has changed. */
  private async newLink(
    tx: Db,
    user: StaffUser,
    email: string,
    kind: StaffLinkMail['kind'],
    target: repo.NewLink['for'],
    now: Date,
    { locale }: StaffRequestMeta,
  ): Promise<void> {
    const token = randomToken();
    await repo.closeLinks(tx, email, now);
    await repo.insertLink(tx, {
      email,
      tokenHash: sha256Hex(token),
      now,
      expiresAt: new Date(now.getTime() + SETUP_LINK_MS),
      createdBy: user.staffId,
      for: target,
    });
    if (!(await this.deps.sendLink({ to: email, kind, token, locale })))
      throw new AppError('SERVICE_UNAVAILABLE');
  }
}
