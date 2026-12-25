import { AppError } from './errors';

/**
 * CR-020 C2b (RULE-107): what the owner and the admins of an organization do and a member does not. One closed list,
 * checked by the session guard before anything runs; the database refuses the same writes to a member (restrictive
 * `*_admin_*` policies, definer functions). In an individual account the person is always the owner.
 *
 * What a member may change depends on the content of a few requests; those routes ask {@link assertAdmin} themselves:
 * the settings (language, time zone and appearance are the member's own), an upload and the Trash (a chat attachment and
 * the own items are the member's, knowledge is shared).
 */
export type MemberRole = 'owner' | 'admin' | 'member';

const READING = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Closed to a member, reading included. */
const ADMIN_ONLY = [
  '/api/v1/account/agents',
  '/api/v1/account/members',
  '/api/v1/account/invitations',
  '/api/v1/activity-log',
  '/api/v1/ai',
  '/api/v1/usage',
];
/** A member may read these, not change them. */
const ADMIN_WRITES = ['/api/v1/agents', '/api/v1/kb', '/api/v1/settings/notification-preferences'];
/** The owner alone (API-156 is refused by its service, which also needs a fresh password and code). */
const OWNER_ONLY = ['/api/v1/privacy/delete-everything'];

const under = (list: readonly string[], pathname: string) =>
  list.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));

export function neededRole(method: string, pathname: string): MemberRole {
  if (under(OWNER_ONLY, pathname)) return 'owner';
  if (under(ADMIN_ONLY, pathname)) return 'admin';
  const writes = !READING.has(method.toUpperCase());
  if (writes && under(ADMIN_WRITES, pathname)) return 'admin';
  if (writes && /^\/api\/v1\/documents\/[^/]+\/access$/.test(pathname)) return 'admin';
  return 'member';
}

const RANK: Record<MemberRole, number> = { member: 0, admin: 1, owner: 2 };

export function assertRole(role: MemberRole, needed: MemberRole): void {
  if (RANK[role] < RANK[needed]) throw new AppError('FORBIDDEN');
}

/** For a route whose answer depends on what the request names (see above). */
export function assertAdmin(user: { role: MemberRole }): void {
  assertRole(user.role, 'admin');
}
