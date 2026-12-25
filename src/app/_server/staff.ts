import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

import { STAFF_COOKIE } from '@/lib/cookies';
import { assertStaffCsrf } from '@/lib/csrf';
import { AppError, isAppError } from '@/lib/errors';
import type { ApiContext } from '@/lib/http';
import { enforceRateLimit, RATE_LIMITS, type RateLimitRule } from '@/lib/rate-limit';
import { appOrigin, clientIp, readCookie, userAgent } from '@/lib/request';
import {
  staffCan,
  type PlatformOwnerAction,
  type StaffPermission,
  type StaffRequestMeta,
  type StaffUser,
} from '@/modules/staff-auth';

import { container } from './container';

/** CR-020 C3 (W-C3b): requests of the portal come from its own address, never from the customer app. */
function assertPortalRequest(request: Request): void {
  const { env } = container();
  // Both hosts have the scheme of the app's address: https everywhere except in the local browser tests.
  const scheme = env.NEXT_PUBLIC_APP_URL?.startsWith('http://') ? 'http' : 'https';
  const origin = env.ADMIN_HOST
    ? `${scheme}://${env.ADMIN_HOST}`
    : appOrigin(request, env.NEXT_PUBLIC_APP_URL);
  assertStaffCsrf(request, origin);
}

export function staffMeta(request: Request, { requestId, locale }: ApiContext): StaffRequestMeta {
  const ipHash = container().auth.ipHash(clientIp(request));
  return { ipHash, userAgent: userAgent(request), requestId, locale };
}

/** Endpoints before the sign-in: the portal check and the limit per IP address. */
export async function publicStaffRequest(
  request: Request,
  ctx: ApiContext,
  bucket: string,
  rule: RateLimitRule = RATE_LIMITS.staffSignIn,
): Promise<StaffRequestMeta> {
  assertPortalRequest(request);
  const c = container();
  const meta = staffMeta(request, ctx);
  await enforceRateLimit(c.globalDb, `ip:${meta.ipHash}:${bucket}`, rule, c.clock);
  return meta;
}

export interface StaffOptions {
  bucket: string;
  rule?: RateLimitRule;
  /** RULE-115: refused without it, and the refusal is written to the audit log. */
  permission?: StaffPermission;
  /** The same for something that no permission allows (RULE-115). */
  platformOwnerAction?: PlatformOwnerAction;
  /** Only API-202, API-203, API-216 and API-217: they work before the authenticator app is set up (RULE-134). */
  allowEnrolmentOnly?: boolean;
  /** Sent by the page itself: does not count as activity (30 minutes, ADR-038 §3). */
  background?: boolean;
}

/** Every other endpoint of the admin host. The staff member is read again on every call. */
export async function requireStaff(
  request: Request,
  ctx: ApiContext,
  options: StaffOptions,
): Promise<StaffUser> {
  assertPortalRequest(request);
  const c = container();
  const { background } = options;
  const user = await c.staffAuth.authenticate(readCookie(request, STAFF_COOKIE), { background });
  const key = `staff:${user.sessionId}:${options.bucket}`;
  await enforceRateLimit(c.globalDb, key, options.rule ?? RATE_LIMITS.staffRead, c.clock);
  if (user.enrolmentOnly && !options.allowEnrolmentOnly) throw new AppError('AUTHENTICATOR_APP_REQUIRED');
  if (options.permission && !staffCan(user, options.permission)) {
    await c.staffAuth.recordRefusal(user, options.permission, ctx.requestId);
    throw new AppError('FORBIDDEN');
  }
  if (options.platformOwnerAction && !user.isPlatformOwner) {
    await c.staffAuth.recordRefusal(user, options.platformOwnerAction, ctx.requestId);
    throw new AppError('FORBIDDEN');
  }
  return user;
}

/** The signed-in staff member for the portal's pages, read once per request; null when signed out. */
export const staffUser = cache(async function staffUser(): Promise<StaffUser | null> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (!token) return null;
  try {
    return await container().staffAuth.authenticate(token);
  } catch (error) {
    if (isAppError(error) && (error.code === 'UNAUTHENTICATED' || error.code === 'SESSION_IDLE_TIMEOUT'))
      return null;
    throw error;
  }
});

/** Pages behind the sign-in; without the authenticator app only its set-up page opens (RULE-134). */
export async function requireStaffPage(locale: string): Promise<StaffUser> {
  const user = await staffUser();
  if (!user) redirect(`/${locale}/admin/sign-in`);
  if (user.enrolmentOnly) redirect(`/${locale}/admin/enrol-app`);
  return user;
}
