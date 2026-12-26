import { cache } from 'react';

import { setRequestAccountContext } from '@/lib/db/context';
import { AppError } from '@/lib/errors';
import { RATE_LIMITS, type RateLimitRule } from '@/lib/rate-limit';
import { countsAsActivity } from '@/lib/session-activity';
import type { SessionUser } from '@/modules/auth';
import type { StaffUser } from '@/modules/staff-auth';

import { container } from './container';
import { requireStaff, staffUser } from './staff';

/**
 * CR-028 (RULE-161, ADR-045): the workspace of the platform owner. Its account and person come from the staff session, never
 * from a customer login. Null while it was not opened yet (API-249).
 */
async function workspaceOf(staff: StaffUser): Promise<SessionUser | null> {
  const found = await container().staff.workspace(staff.staffId);
  if (!found) return null;
  setRequestAccountContext({ ...found, actor: 'member' });
  return {
    ...found,
    sessionId: staff.sessionId,
    email: staff.email,
    role: 'owner',
    endsAt: staff.expiresAt,
  };
}

/** A request of the closed list on the admin host (`host-guard.ts`): the portal's own rules, then the workspace. */
export async function workspaceRequest(
  request: Request,
  limit: { bucket: string; rule: RateLimitRule } | undefined,
): Promise<SessionUser> {
  const staff = await requireStaff(
    request,
    { requestId: crypto.randomUUID(), locale: 'en' },
    {
      bucket: `workspace:${limit?.bucket ?? 'default'}`,
      rule: limit?.rule ?? RATE_LIMITS.default,
      platformOwnerAction: 'workspace.open',
      background: !countsAsActivity(request.method, new URL(request.url)),
    },
  );
  const user = await workspaceOf(staff);
  if (!user) throw new AppError('NOT_FOUND');
  return user;
}

/** The same for the pages, read once per request. The layout of the portal has asked for the sign-in. */
export const workspaceUser = cache(async function workspaceUser(): Promise<SessionUser | null> {
  const staff = await staffUser();
  return staff?.isPlatformOwner && !staff.enrolmentOnly ? workspaceOf(staff) : null;
});
