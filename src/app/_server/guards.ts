import { assertAccountWritable, currentAccountState, needsWritableAccount } from '@/lib/account-state';
import { SESSION_COOKIE } from '@/lib/cookies';
import { assertCsrf } from '@/lib/csrf';
import { setRequestAccountContext } from '@/lib/db/context';
import { AppError } from '@/lib/errors';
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
  await enforceRateLimit(c.globalDb, `ip:${meta.ipHash}:${bucket}`, rule, c.clock);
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

/** CR-020 C1 (ADR-023 §11, EC-184): the account the screen was rendered for. */
export const ACCOUNT_HEADER = 'x-account-id';

/**
 * CR-020 C1 (RULE-105, EC-184): a request sent from a tab that still shows another account is refused before
 * anything runs. Without the header (older clients, scripts) the session's account is used.
 */
export function assertAccountHeader(request: Request, accountId: string): void {
  const sent = request.headers.get(ACCOUNT_HEADER);
  if (sent !== null && sent.trim().toLowerCase() !== accountId.toLowerCase())
    throw new AppError('ACCOUNT_SWITCHED');
}

/**
 * Every customer endpoint: CSRF check on state-changing methods, session from the HttpOnly cookie with the
 * idle timeout (RULE-065), the forced password change (CR-017 RULE-096), the per-session rate limit, then
 * (CR-020 C1) the account context for every tenant query of the request (ADR-022 §2), the `X-Account-Id` check
 * (EC-184) and the account state guard for writes (ADR-032 skeleton).
 */
export async function requireOwner(request: Request, options: OwnerOptions = {}): Promise<SessionUser> {
  const c = container();
  assertCsrf(request, appOrigin(request, c.env.NEXT_PUBLIC_APP_URL));
  const user = await c.auth.authenticate(readCookie(request, SESSION_COOKIE));
  if (!options.allowWhilePasswordChangeRequired) c.auth.assertPasswordChangeNotRequired(user);
  const { bucket, rule } = options.rateLimit ?? { bucket: 'default', rule: RATE_LIMITS.default };
  await enforceRateLimit(c.globalDb, `session:${user.sessionId}:${bucket}`, rule, c.clock);
  assertAccountHeader(request, user.accountId);
  setRequestAccountContext({ userId: user.userId, accountId: user.accountId, actor: 'member' });
  if (needsWritableAccount(request.method, new URL(request.url).pathname)) {
    assertAccountWritable(await currentAccountState(c.db));
  }
  return user;
}
