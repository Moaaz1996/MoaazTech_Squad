import { randomToken, sha256Hex } from '@/lib/crypto/hash';
import type { Db, GlobalDb } from '@/lib/db/types';
import { AppError, databaseRefusal } from '@/lib/errors';
import { intlLocaleOf } from '@/lib/i18n/config';
import { messagesFor } from '@/lib/i18n/messages';
import { logger } from '@/lib/logger';
import { liveAddOns } from '@/lib/add-ons';
import { placeOf, type PlaceApi } from '@/lib/places';
import type { Clock } from '@/lib/time/clock';
import {
  maskEmail,
  type ActivityEvent,
  type ActivityMetadata,
  type AuthService,
  type LoginUser,
  type RequestMeta,
  type SecurityCodeMailer,
  type SessionUser,
} from '@/modules/auth';

import * as repo from './repo';
import type { InvitationCreate, PlacePatch } from './schemas';

/**
 * CR-020 C2b (US-107, US-108; RULE-107..RULE-110, RULE-124; ADR-023 §5..§8): members, invitations and the ownership of an
 * organization. The rules that must hold at the same moment (seat limit, daily limit, one owner, single use) are decided
 * by the database; this service adds who is told and how.
 */
export interface MemberApi {
  userId: string;
  email: string;
  displayName: string | null;
  role: SessionUser['role'];
  state: 'active';
  joinedAt: string;
}
export interface InvitationApi {
  id: string;
  email: string;
  role: repo.InvitedRole;
  invitedBy: string;
  createdAt: string;
  expiresAt: string;
}
/** API-139 `InvitationPreview`. */
export interface InvitationPreview {
  organizationName: string;
  role: repo.InvitedRole;
  emailMasked: string;
  expiresAt: string;
}
export interface OwnershipTransferApi {
  id: string;
  fromUserId: string;
  toUserId: string;
  expiresAt: string;
}
/** API `TeamTotals` (RULE-157): the limits of the plan for the whole team, and what it has used together. */
export interface TeamTotals {
  limits: { platformSearches: number; activeTasks: number };
  used: { platformSearches: number; activeTasks: number };
}
export type MemberNotice =
  | 'memberJoined'
  | 'roleChangedToAdmin'
  | 'roleChangedToMember'
  | 'ownershipOffered'
  | 'ownershipAccepted'
  | 'ownershipReceived'
  | 'ownershipDeclined'
  | 'ownershipWithdrawn'
  | 'ownershipOfferEnded'
  | 'ownershipExpired';

export interface MemberDeps {
  /** Tenant connection. */
  db: Db;
  /** Login connection: an invitation is opened and accepted before a membership exists. */
  globalDb: GlobalDb;
  clock: Clock;
  auth: Pick<AuthService, 'openAccount' | 'myAccounts'>;
  mailer?: Pick<SecurityCodeMailer, 'sendServiceMail'>;
  /** Public base URL for the invitation link. */
  appUrl: string;
  /** An in-app notice for one member of an account, written in that member's own context after the change. */
  notifyMember: (input: {
    accountId: string;
    userId: string;
    template: MemberNotice;
    params?: Record<string, string>;
    link: string;
    email?: boolean;
  }) => void;
  activity: (
    tx: Db,
    accountId: string,
    event: ActivityEvent,
    meta: RequestMeta | null,
    metadata: ActivityMetadata,
  ) => Promise<void>;
  /** An in-app notice for the member whose context this already is, in the caller's transaction. */
  notifySelf: (
    tx: Db,
    input: { accountId: string; template: MemberNotice; dedupeKey: string },
  ) => Promise<unknown>;
}

const MEMBERS_PAGE = '/settings/members';

export class MemberService {
  constructor(private readonly deps: MemberDeps) {}

  private requireAdmin(user: SessionUser): void {
    if (user.role === 'member') throw new AppError('FORBIDDEN');
  }

  /** The organization's name; an individual account has no members and no invitations (RULE-106). */
  private async organization(db: Db): Promise<string> {
    const name = await repo.organizationName(db);
    if (name === null) throw new AppError('FORBIDDEN');
    return name;
  }

  // --- Members (API-148..API-151) ------------------------------------------------------------------------

  async list(user: SessionUser): Promise<{ items: MemberApi[]; nextCursor: null }> {
    this.requireAdmin(user);
    await this.organization(this.deps.db);
    const rows = await repo.listMembers(this.deps.db);
    return {
      items: rows.map((m) => ({
        userId: m.user_id,
        email: m.email,
        displayName: m.display_name,
        role: m.role,
        state: 'active',
        joinedAt: new Date(m.joined_at).toISOString(),
      })),
      nextCursor: null,
    };
  }

  async changeRole(
    user: SessionUser,
    userId: string,
    role: repo.InvitedRole,
    meta: RequestMeta,
  ): Promise<MemberApi> {
    const { changed, organization, offer } = await this.deps.db.transaction(async (tx) => {
      const open = await repo.openTransfer(tx, this.deps.clock.now());
      const done = await repo.changeRole(tx, userId, role);
      if (done) {
        await this.deps.activity(tx, user.accountId, 'member_role_changed', meta, { userId, role });
      }
      return { changed: done, organization: await this.organization(tx), offer: open };
    });
    if (changed) {
      this.deps.notifyMember({
        accountId: user.accountId,
        userId,
        template: role === 'admin' ? 'roleChangedToAdmin' : 'roleChangedToMember',
        params: { organization },
        link: '/settings',
      });
      if (role === 'member') this.offerEnded(user.accountId, userId, offer);
    }
    const member = (await repo.listMembers(this.deps.db)).find((m) => m.user_id === userId);
    if (!member) throw new AppError('NOT_FOUND');
    return {
      userId,
      email: member.email,
      displayName: member.display_name,
      role: member.role,
      state: 'active',
      joinedAt: new Date(member.joined_at).toISOString(),
    };
  }

  /** The admin of an open offer left, was removed or is no admin any more (EC-194): the owner is told. */
  private offerEnded(accountId: string, userId: string, offer: repo.TransferRow | undefined): void {
    if (offer && offer.to_user_id === userId) {
      this.deps.notifyMember({
        accountId,
        userId: offer.from_user_id,
        template: 'ownershipOfferEnded',
        link: MEMBERS_PAGE,
      });
    }
  }

  async remove(user: SessionUser, userId: string, meta: RequestMeta): Promise<void> {
    this.requireAdmin(user);
    // Leaving is its own request (API-151): it answers where to go next.
    if (userId === user.userId) throw new AppError(user.role === 'owner' ? 'OWNER_PROTECTED' : 'CONFLICT');
    await this.end(user, userId, 'member_removed', meta);
  }

  /** API-151. The session still names the account just left; the answer says which one to open next. */
  async leave(
    user: SessionUser,
    meta: RequestMeta,
  ): Promise<{ next: 'switch_account' | 'create_account'; accountId: string | null }> {
    await this.end(user, user.userId, 'member_left', meta);
    const { accounts } = await this.deps.auth.myAccounts(user.userId);
    const next = accounts.find((a) => a.can_open)?.account_id ?? null;
    return { next: next ? 'switch_account' : 'create_account', accountId: next };
  }

  private async end(
    user: SessionUser,
    userId: string,
    event: 'member_removed' | 'member_left',
    meta: RequestMeta,
  ): Promise<void> {
    const { db, globalDb, clock } = this.deps;
    const now = clock.now();
    const { organization, email, offer } = await db.transaction(async (tx) => {
      const before = {
        organization: await this.organization(tx),
        email: await repo.memberEmail(tx, userId),
        offer: await repo.openTransfer(tx, now),
      };
      // Written first: after the membership ended, the person who leaves can write nothing here any more.
      await this.deps.activity(tx, user.accountId, event, meta, { userId });
      await repo.endMembership(tx, userId, now);
      return before;
    });
    this.offerEnded(user.accountId, userId, offer);
    if (!email) return;
    const preferences = await repo.preferencesOf(globalDb, userId, user.accountId);
    const language = preferences?.language ?? 'en';
    const t = messagesFor(language).memberMails;
    const until = new Intl.DateTimeFormat(intlLocaleOf(language), {
      dateStyle: 'long',
      timeZone: preferences?.timeZone ?? 'Asia/Riyadh',
    }).format(new Date(now.getTime() + 30 * 86_400_000));
    const text = event === 'member_left' ? t.left : t.removed;
    const sent = await this.deps.mailer?.sendServiceMail({
      to: email,
      language,
      subject: fill(text.subject, { organization }),
      paragraphs: [fill(text.body, { organization }), fill(t.kept, { date: until })],
      footer: t.footer,
      idempotencyKey: `${event}-${user.accountId}-${userId}-${now.getTime()}`,
    });
    if (!sent?.ok) logger.warn({ event: 'members.end_mail_not_sent' });
  }

  // --- Places (API-230, API-231; CR-026, RULE-157) -------------------------------------------------------

  /** Every place and the totals for the owner and the admins, the own place for a member; a personal account has none. */
  async places(): Promise<{ items: PlaceApi[]; team: TeamTotals | null }> {
    const { db, clock } = this.deps;
    if ((await repo.organizationName(db)) === null) throw new AppError('CONFLICT');
    const [rows, team, addOns] = await Promise.all([
      repo.places(db, clock.now()),
      repo.teamTotals(db, clock.now()),
      liveAddOns(db),
    ]);
    return {
      items: rows.map((row) => placeOf(row, addOns)),
      team: team
        ? {
            limits: { platformSearches: team.search_limit, activeTasks: team.task_limit },
            used: { platformSearches: team.searches, activeTasks: team.active_tasks },
          }
        : null,
    };
  }

  /** Owner only, never more than the team has; the database decides both, also for two changes at once (EC-307). */
  async setPlaceLimits(
    user: SessionUser,
    placeId: string,
    values: PlacePatch,
    meta: RequestMeta,
  ): Promise<PlaceApi> {
    await this.deps.db.transaction(async (tx) => {
      const refused = await repo.setPlaceLimits(tx, placeId, values);
      if (refused) {
        throw new AppError('VALIDATION_FAILED', {
          rule: 'RULE-157',
          localizedDetail: { key: 'partTooBig', params: { left: refused.left } },
          fieldErrors: [{ field: refused.field, message: `At most ${refused.left}.` }],
        });
      }
      await this.deps.activity(tx, user.accountId, 'place_changed', meta, {
        placeId,
        ...Object.fromEntries(
          Object.entries(values).map(([key, value]) => [
            key,
            value ?? (key === 'tokenLimit' ? 'none' : 'equal'),
          ]),
        ),
      });
    });
    const place = (await this.places()).items.find((p) => p.id === placeId);
    if (!place) throw new AppError('NOT_FOUND');
    return place;
  }

  // --- Invitations (API-139, API-140, API-152..API-155) ----------------------------------------------------

  async invitations(user: SessionUser): Promise<{ items: InvitationApi[]; nextCursor: null }> {
    this.requireAdmin(user);
    await this.organization(this.deps.db);
    const rows = await repo.openInvitations(this.deps.db, this.deps.clock.now());
    return { items: rows.map(toInvitation), nextCursor: null };
  }

  seatNumbers() {
    return repo.seats(this.deps.db, this.deps.clock.now());
  }

  /** How many seats are used, for the members page. */
  async seats(): Promise<{ limit: number; used: number; perDay: number }> {
    const row = await this.seatNumbers();
    return {
      limit: row?.seat_limit ?? 0,
      used: (row?.members ?? 0) + (row?.open_invitations ?? 0),
      perDay: row?.daily_invitations ?? 0,
    };
  }

  async invite(user: SessionUser, input: InvitationCreate, meta: RequestMeta): Promise<InvitationApi> {
    return this.send(user, input, undefined, meta);
  }

  /** API-154: a new link and three new days; the old link stops working in the same transaction (EC-186). */
  async resend(user: SessionUser, invitationId: string, meta: RequestMeta): Promise<InvitationApi> {
    return this.send(user, undefined, invitationId, meta);
  }

  private async send(
    user: SessionUser,
    input: InvitationCreate | undefined,
    replaces: string | undefined,
    meta: RequestMeta,
  ): Promise<InvitationApi> {
    this.requireAdmin(user);
    const { db, globalDb, clock, mailer } = this.deps;
    const now = clock.now();
    const token = randomToken();
    let created: { row: repo.InvitationRow; organization: string };
    try {
      created = await db.transaction(async (tx) => {
        const row = await repo.createInvitation(tx, {
          email: input?.email ?? '',
          role: input?.role ?? 'member',
          tokenHash: sha256Hex(token),
          now,
          replaces,
        });
        await this.deps.activity(tx, user.accountId, 'member_invited', meta, {
          invitationId: row.id,
          role: row.role,
        });
        return { row, organization: await this.organization(tx) };
      });
    } catch (error) {
      const refusal = databaseRefusal(error);
      if (refusal === 'SEAT_LIMIT_REACHED' || refusal === 'INVITATION_LIMIT_REACHED') {
        const { limit, perDay } = await this.seats();
        const day = 86_400_000;
        throw refusal === 'SEAT_LIMIT_REACHED'
          ? new AppError(refusal, { localizedDetail: { key: 'seatLimit', params: { limit } } })
          : new AppError(refusal, {
              localizedDetail: { key: 'invitationLimit', params: { limit: perDay } },
              retryAfterSeconds: Math.ceil((day - (now.getTime() % day)) / 1000),
            });
      }
      throw error;
    }
    const { row, organization } = created;
    // The person's own language when the address has a login, else the language of the one who invites.
    const loginId = await repo.loginByEmail(globalDb, row.email_norm);
    const preferences =
      (loginId ? await repo.preferencesOf(globalDb, loginId, null) : undefined) ??
      (await repo.preferencesOf(globalDb, user.userId, user.accountId));
    const language = preferences?.language ?? 'en';
    const t = messagesFor(language).memberMails;
    const until = new Intl.DateTimeFormat(intlLocaleOf(language), {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: preferences?.timeZone ?? 'Asia/Riyadh',
      hourCycle: 'h23',
    }).format(new Date(row.expires_at));
    const sent = await mailer
      ?.sendServiceMail({
        to: row.email_norm,
        language,
        subject: fill(t.invitation.subject, { organization }),
        paragraphs: [
          fill(row.role === 'admin' ? t.invitation.bodyAdmin : t.invitation.bodyMember, { organization }),
          fill(t.invitation.valid, { date: until }),
          t.invitation.notYou,
        ],
        link: {
          label: t.invitation.open,
          url: new URL(`/${language}/invitations/${token}`, this.deps.appUrl).toString(),
        },
        footer: t.footer,
        idempotencyKey: row.id,
      })
      .catch(() => ({ ok: false as const }));
    if (!sent?.ok) {
      // Nobody has the link: the invitation is taken back, so that the seat is free and it can be tried again.
      await repo.cancelInvitation(db, row.id, clock.now());
      logger.warn({ event: 'members.invitation_not_sent' });
      throw new AppError('SERVICE_UNAVAILABLE', { localizedDetail: { key: 'invitationNotSent' } });
    }
    return toInvitation(row);
  }

  async cancelInvitation(user: SessionUser, invitationId: string, meta: RequestMeta): Promise<void> {
    this.requireAdmin(user);
    await this.deps.db.transaction(async (tx) => {
      await repo.cancelInvitation(tx, invitationId, this.deps.clock.now());
      await this.deps.activity(tx, user.accountId, 'invitation_cancelled', meta, { invitationId });
    });
  }

  /** API-135: the open invitations to this login's own address. */
  async invitationsOf(userId: string) {
    const rows = await repo.invitationsOf(this.deps.globalDb, userId, this.deps.clock.now());
    return rows.map((r) => ({
      invitationId: r.invitation_id,
      organizationName: r.organization_name,
      role: r.role,
      expiresAt: new Date(r.expires_at).toISOString(),
    }));
  }

  /** API-139: what the page of the link shows; the address only masked (EC-188). */
  async preview(token: string): Promise<InvitationPreview> {
    return toPreview(await this.byToken(token));
  }

  private async byToken(token: string): Promise<repo.InvitationByToken> {
    const row = await repo.invitationByToken(this.deps.globalDb, sha256Hex(token), this.deps.clock.now());
    if (!row) throw new AppError('INVITATION_INVALID');
    return row;
  }

  /** The page of the link when somebody is signed in: `mine` says whether the invitation is for that address (EC-188). */
  async previewFor(token: string, email: string): Promise<InvitationPreview & { mine: boolean }> {
    const row = await this.byToken(token);
    return { ...toPreview(row), mine: row.email_norm === email.toLowerCase() };
  }

  /** A sign-up from the link (API-130) is refused before a code is sent when it could not end in the organization. */
  async assertUsableBy(token: string, email: string): Promise<void> {
    const { mine, emailMasked } = await this.previewFor(token, email);
    if (!mine)
      throw new AppError('INVITATION_EMAIL_MISMATCH', {
        localizedDetail: { key: 'invitationFor', params: { email: emailMasked } },
      });
  }

  /** API-140: a member at once, and the organization is the open account. */
  async accept(user: LoginUser, token: string, meta: RequestMeta) {
    const { globalDb, clock, auth } = this.deps;
    let joined: Awaited<ReturnType<typeof repo.acceptInvitation>>;
    try {
      joined = await repo.acceptInvitation(globalDb, sha256Hex(token), user.userId, clock.now());
    } catch (error) {
      if (databaseRefusal(error) === 'INVITATION_EMAIL_MISMATCH') {
        const { emailMasked } = await this.preview(token);
        throw new AppError('INVITATION_EMAIL_MISMATCH', {
          localizedDetail: { key: 'invitationFor', params: { email: emailMasked } },
        });
      }
      throw error;
    }
    this.joined(joined.account_id, joined.invited_by, user.email);
    return auth.openAccount(user, joined.account_id, meta);
  }

  /** RULE-108: the inviter gets an in-app notice (also after a sign-up from the link). */
  joined(accountId: string, invitedBy: string, email: string): void {
    this.deps.notifyMember({
      accountId,
      userId: invitedBy,
      template: 'memberJoined',
      params: { email },
      link: MEMBERS_PAGE,
    });
  }

  // --- Ownership (API-156..API-158) ------------------------------------------------------------------------

  async transfer(user: SessionUser): Promise<OwnershipTransferApi | null> {
    if (user.role === 'member') return null;
    const row = await repo.openTransfer(this.deps.db, this.deps.clock.now());
    return row ? toTransfer(row) : null;
  }

  /** The route asked for password and code just before (RULE-089). Nothing changes until the admin accepts. */
  async offerOwnership(
    user: SessionUser,
    toUserId: string,
    meta: RequestMeta,
  ): Promise<OwnershipTransferApi> {
    if (user.role !== 'owner') throw new AppError('FORBIDDEN');
    const { row, organization } = await this.deps.db.transaction(async (tx) => {
      const offer = await repo.offerOwnership(tx, toUserId, this.deps.clock.now());
      await this.deps.activity(tx, user.accountId, 'ownership_offered', meta, { userId: toUserId });
      return { row: offer, organization: await this.organization(tx) };
    });
    this.deps.notifyMember({
      accountId: user.accountId,
      userId: toUserId,
      template: 'ownershipOffered',
      params: { organization },
      link: MEMBERS_PAGE,
      email: true,
    });
    return toTransfer(row);
  }

  async acceptOwnership(user: SessionUser, meta: RequestMeta): Promise<{ role: 'owner' }> {
    const { former, organization } = await this.deps.db.transaction(async (tx) => {
      const from = await repo.acceptOwnership(tx, this.deps.clock.now());
      await this.deps.activity(tx, user.accountId, 'ownership_transferred', meta, {
        userId: user.userId,
        formerOwnerId: from,
      });
      return { former: from, organization: await this.organization(tx) };
    });
    // UC-032 step 4: both get an e-mail.
    const notice = { accountId: user.accountId, params: { organization }, link: MEMBERS_PAGE, email: true };
    this.deps.notifyMember({ ...notice, userId: former, template: 'ownershipAccepted' });
    this.deps.notifyMember({ ...notice, userId: user.userId, template: 'ownershipReceived' });
    return { role: 'owner' };
  }

  /** Hourly, in the owner's run (EC-194): offers nobody accepted within 7 days end and the owner is told. */
  async expireOffers(accountId: string): Promise<void> {
    const { db, clock } = this.deps;
    await db.transaction(async (tx) => {
      const ended = await repo.expireOffers(tx, clock.now());
      for (const id of ended) {
        await this.deps.activity(tx, accountId, 'ownership_offer_ended', null, { reason: 'expired' });
        await this.deps.notifySelf(tx, {
          accountId,
          template: 'ownershipExpired',
          dedupeKey: `ownership:${id}`,
        });
      }
    });
  }

  /** API-158: the owner takes the offer back, or its admin declines it; the other one is told. */
  async cancelOwnership(user: SessionUser, meta: RequestMeta): Promise<void> {
    const ended = await this.deps.db.transaction(async (tx) => {
      const row = await repo.cancelOwnership(tx, this.deps.clock.now());
      await this.deps.activity(tx, user.accountId, 'ownership_offer_ended', meta, {
        reason: row.from_user_id === user.userId ? 'owner_cancelled' : 'declined',
      });
      return row;
    });
    const byOwner = ended.from_user_id === user.userId;
    this.deps.notifyMember({
      accountId: user.accountId,
      userId: byOwner ? ended.to_user_id : ended.from_user_id,
      template: byOwner ? 'ownershipWithdrawn' : 'ownershipDeclined',
      link: MEMBERS_PAGE,
    });
  }
}

/** `{name}` placeholders; a name typed by a person is one line of plain text (SEC-074). */
function fill(text: string, params: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (params[name] ?? match).replace(/\s+/g, ' '));
}

function toPreview(row: repo.InvitationByToken): InvitationPreview {
  return {
    organizationName: row.organization_name,
    role: row.role,
    emailMasked: maskEmail(row.email_norm),
    expiresAt: new Date(row.expires_at).toISOString(),
  };
}

function toInvitation(row: repo.InvitationRow): InvitationApi {
  return {
    id: row.id,
    email: row.email_norm,
    role: row.role,
    invitedBy: row.invited_by,
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  };
}

function toTransfer(row: repo.TransferRow): OwnershipTransferApi {
  return {
    id: row.id,
    fromUserId: row.from_user_id,
    toUserId: row.to_user_id,
    expiresAt: new Date(row.expires_at).toISOString(),
  };
}
