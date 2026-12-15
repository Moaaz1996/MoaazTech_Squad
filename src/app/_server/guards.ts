import { SESSION_COOKIE } from '@/lib/cookies';
import { assertCsrf } from '@/lib/csrf';
import { enforceRateLimit, RATE_LIMITS, type RateLimitRule } from '@/lib/rate-limit';
import { appOrigin, clientIp, readCookie, userAgent } from '@/lib/request';
import type { RequestMeta, SessionUser } from '@/modules/auth';

import { container } from './container';

/** Hashed IP and truncated user agent for counters and the activity log. */
export function requestMeta(request: Request): RequestMeta {
  return { ipHash: container().auth.ipHash(clientIp(request)), userAgent: userAgent(request) };
}

/** Per-IP rate limit for public endpoints (sign-in, second factor). */
export async function limitByIp(request: Request, bucket: string, rule: RateLimitRule): Promise<RequestMeta> {
  const c = container();
  const meta = requestMeta(request);
  await enforceRateLimit(c.db, `ip:${meta.ipHash}:${bucket}`, rule, c.clock);
  return meta;
}

export interface OwnerOptions {
  /** Bucket name and rule; defaults to 120/min per session. */
  rateLimit?: { bucket: string; rule: RateLimitRule };
  /**
   * CR-017 RULE-096: only API-008 (GET /me), API-006 (sign-out), API-121 (`change_password` only, checked by the
   * service), API-122 and API-124 set this. Every other route answers `403 PASSWORD_CHANGE_REQUIRED` while the
   * session is marked "password change required".
   */
  allowWhilePasswordChangeRequired?: boolean;
}

/**
 * Every owner endpoint: CSRF check on state-changing methods, session from the HttpOnly cookie with the
 * 60-minute idle timeout (RULE-065), the forced password change (CR-017 RULE-096), then the per-session rate limit.
 */
export async function requireOwner(request: Request, options: OwnerOptions = {}): Promise<SessionUser> {
  const c = container();
  assertCsrf(request, appOrigin(request, c.env.NEXT_PUBLIC_APP_URL));
  const user = await c.auth.authenticate(readCookie(request, SESSION_COOKIE));
  if (!options.allowWhilePasswordChangeRequired) c.auth.assertPasswordChangeNotRequired(user);
  const { bucket, rule } = options.rateLimit ?? { bucket: 'default', rule: RATE_LIMITS.default };
  await enforceRateLimit(c.db, `session:${user.sessionId}:${bucket}`, rule, c.clock);
  return user;
}
