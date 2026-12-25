import { one, type Db } from '@/lib/db/types';
import type { PlaceRow } from '@/lib/places';

import type { PlacePatch } from './schemas';

/**
 * SQL of members, invitations and ownership (CR-020 C2b). Reads run under Row Level Security of the open account; every
 * change is one definer function that checks the caller's role again and refuses with the API's error code (SEC-058).
 */
export type InvitedRole = 'admin' | 'member';

export interface MemberRow {
  user_id: string;
  email: string;
  display_name: string | null;
  role: 'owner' | InvitedRole;
  joined_at: Date;
}

export async function listMembers(db: Db): Promise<MemberRow[]> {
  return db.query<MemberRow>(
    `select m.user_id, u.email, u.display_name, m.role, m.joined_at
     from public.membership m join public.app_user u on u.id = m.user_id
     where m.account_id = (select app.current_account()) and m.state = 'active'
     order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, lower(u.email), m.user_id`,
  );
}

export async function changeRole(db: Db, userId: string, role: InvitedRole): Promise<boolean> {
  return one(
    await db.query<{ changed: boolean }>(`select app.change_member_role($1, $2) as changed`, [userId, role]),
  ).changed;
}

export async function endMembership(db: Db, userId: string, now: Date): Promise<void> {
  await db.query(`select app.end_membership($1, $2)`, [userId, now]);
}

/** Null in an individual account, which has no members (RULE-106). */
export async function organizationName(db: Db): Promise<string | null> {
  const [row] = await db.query<{ name: string | null }>(
    `select name from public.account where id = (select app.current_account()) and type = 'organization'`,
  );
  return row?.name ?? null;
}

export async function memberEmail(db: Db, userId: string): Promise<string | undefined> {
  const [row] = await db.query<{ email: string }>(`select email from public.app_user where id = $1`, [
    userId,
  ]);
  return row?.email;
}

// --- Invitations -----------------------------------------------------------------------------------------

export interface InvitationRow {
  id: string;
  email_norm: string;
  role: InvitedRole;
  invited_by: string;
  created_at: Date;
  expires_at: Date;
}
const INVITATION_COLUMNS = 'id, email_norm, role, invited_by, created_at, expires_at';

export async function openInvitations(db: Db, now: Date): Promise<InvitationRow[]> {
  return db.query<InvitationRow>(
    `select ${INVITATION_COLUMNS} from public.invitation
     where account_id = (select app.current_account()) and expires_at > $1
       and accepted_at is null and cancelled_at is null and superseded_at is null
     order by created_at desc, id`,
    [now],
  );
}

export async function createInvitation(
  db: Db,
  args: { email: string; role: InvitedRole; tokenHash: string; now: Date; replaces?: string },
): Promise<InvitationRow> {
  const { id } = one(
    await db.query<{ id: string }>(`select app.create_invitation($1, $2, $3, $4, $5) as id`, [
      args.email,
      args.role,
      args.tokenHash,
      args.now,
      args.replaces ?? null,
    ]),
  );
  return one(
    await db.query<InvitationRow>(`select ${INVITATION_COLUMNS} from public.invitation where id = $1`, [id]),
  );
}

export async function cancelInvitation(db: Db, id: string, now: Date): Promise<void> {
  await db.query(`select app.cancel_invitation($1, $2)`, [id, now]);
}

/** API-230: the owner and the admins get every place, a member the own one. */
export async function places(db: Db, now: Date): Promise<PlaceRow[]> {
  return db.query<PlaceRow>(`select * from app.current_account_places($1)`, [now]);
}

export interface TeamTotalsRow {
  search_limit: number;
  task_limit: number;
  searches: number;
  active_tasks: number;
}

/** What the team has and has used together; undefined for a member. */
export async function teamTotals(db: Db, now: Date): Promise<TeamTotalsRow | undefined> {
  const [row] = await db.query<TeamTotalsRow>(`select * from app.current_team_totals($1)`, [now]);
  return row;
}

/** API-231: null when it is saved, or which part is too big and how much is left for this place (EC-307). */
export async function setPlaceLimits(
  db: Db,
  placeId: string,
  values: PlacePatch,
): Promise<{ field: 'searchPart' | 'taskPart'; left: number } | null> {
  return one(
    await db.query<{ refused: { field: 'searchPart' | 'taskPart'; left: number } | null }>(
      `select app.set_place_limits($1, $2::jsonb) as refused`,
      [placeId, values],
    ),
  ).refused;
}

export interface SeatsRow {
  seat_limit: number;
  daily_invitations: number;
  members: number;
  open_invitations: number;
}

export async function seats(db: Db, now: Date): Promise<SeatsRow | undefined> {
  const [row] = await db.query<SeatsRow>(`select * from app.current_account_seats($1)`, [now]);
  return row;
}

// --- Before a membership exists (login connection, SEC-070) ------------------------------------------------

export interface InvitationByToken {
  invitation_id: string;
  account_id: string;
  organization_name: string;
  role: InvitedRole;
  email_norm: string;
  expires_at: Date;
}

export async function invitationByToken(
  db: Db,
  tokenHash: string,
  now: Date,
): Promise<InvitationByToken | undefined> {
  const [row] = await db.query<InvitationByToken>(`select * from app.invitation_by_token($1, $2)`, [
    tokenHash,
    now,
  ]);
  return row;
}

/** The open invitations to one login's own address (API-135). */
export async function invitationsOf(
  db: Db,
  userId: string,
  now: Date,
): Promise<{ invitation_id: string; organization_name: string; role: InvitedRole; expires_at: Date }[]> {
  return db.query(`select * from app.my_invitations($1, $2)`, [userId, now]);
}

export async function acceptInvitation(
  db: Db,
  tokenHash: string,
  userId: string,
  now: Date,
): Promise<{ account_id: string; invited_by: string; role: InvitedRole }> {
  return one(await db.query(`select * from app.accept_invitation($1, $2, $3)`, [tokenHash, userId, now]));
}

export async function preferencesOf(
  db: Db,
  userId: string,
  accountId: string | null,
): Promise<{ language: 'ar' | 'en'; timeZone: string } | undefined> {
  const [row] = await db.query<{ ui_language: string; time_zone: string }>(
    `select ui_language, time_zone from app.member_preferences($1, $2)`,
    [userId, accountId],
  );
  return row && { language: row.ui_language === 'ar' ? 'ar' : 'en', timeZone: row.time_zone };
}

/** The login of an address, to write an invitation in the language that person uses. */
export async function loginByEmail(db: Db, email: string): Promise<string | undefined> {
  const [row] = await db.query<{ user_id: string }>(
    `select user_id from identity.login where email_norm = $1`,
    [email],
  );
  return row?.user_id;
}

// --- Ownership -------------------------------------------------------------------------------------------

export interface TransferRow {
  id: string;
  from_user_id: string;
  to_user_id: string;
  expires_at: Date;
}

/** The open offer, visible to the owner and the admins. */
export async function openTransfer(db: Db, now: Date): Promise<TransferRow | undefined> {
  const [row] = await db.query<TransferRow>(
    `select id, from_user_id, to_user_id, expires_at from public.ownership_transfer
     where account_id = (select app.current_account()) and expires_at > $1
       and accepted_at is null and cancelled_at is null`,
    [now],
  );
  return row;
}

export async function offerOwnership(db: Db, toUserId: string, now: Date): Promise<TransferRow> {
  const { id } = one(
    await db.query<{ id: string }>(`select app.offer_ownership($1, $2) as id`, [toUserId, now]),
  );
  return one(
    await db.query<TransferRow>(
      `select id, from_user_id, to_user_id, expires_at from public.ownership_transfer where id = $1`,
      [id],
    ),
  );
}

/** The ids of the offers that ended now because nobody accepted them within 7 days. */
export async function expireOffers(db: Db, now: Date): Promise<string[]> {
  const rows = await db.query<{ id: string }>(`select app.expire_ownership_offers($1) as id`, [now]);
  return rows.map((r) => r.id);
}

export async function acceptOwnership(db: Db, now: Date): Promise<string> {
  return one(await db.query<{ former: string }>(`select app.accept_ownership($1) as former`, [now])).former;
}

export async function cancelOwnership(db: Db, now: Date): Promise<Omit<TransferRow, 'expires_at'>> {
  return one(
    await db.query<Omit<TransferRow, 'expires_at'>>(
      `select transfer_id as id, from_user_id, to_user_id from app.cancel_ownership($1)`,
      [now],
    ),
  );
}
