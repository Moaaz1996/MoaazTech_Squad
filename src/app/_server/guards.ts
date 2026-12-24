import { assertAccountWritable, currentAccountState, needsWritableAccount } from '@/lib/account-state';
import { SESSION_COOKIE } from '@/lib/cookies';
import { assertCsrf } from '@/lib/csrf';
import { setRequestAccountContext } from '@/lib/db/context';
import { AppError } from '@/lib/errors';
import { enforceRateLimit, RATE_LIMITS, type RateLimitRule } from '@/lib/rate-limit';
import { appOrigin, clientIp, readCookie, userAgent } from '@/lib/request';
import { countsAsActivity } from '@/lib/session-activity';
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
  /**
   * CR-020 C2: the browser itself opens this address (OpenRouter sends it back here, API-017), so no `X-Account-Id` can be
   * sent. Only for a route whose own one-time value was issued for this account and session and is checked against both.
   */
  openedByBrowser?: boolean;
}

/** CR-020 C1 (ADR-023 §11, EC-184): the account the screen was rendered for. */
export const ACCOUNT_HEADER = 'x-account-id';

/**
 * Requests about the login, not about the open account: they work from every tab, whichever account it shows
 * (the menu, the switch, the own profile, sign-in, security). Everything else must name its account.
 */
function isLoginRequest(pathname: string): boolean {
  return (
    pathname === '/api/v1/me' || pathname.startsWith('/api/v1/me/') || pathname.startsWith('/api/v1/auth/')
  );
}

/**
 * CR-020 (RULE-105, EC-184; owner answer Q-C1-3): a request sent from a tab that still shows another account is
 * refused before anything runs. Since C2 the header is needed for every request about an account: one without it
 * cannot say which account it means, so it is refused the same way.
 */
export function assertAccountHeader(request: Request, accountId: string): void {
  const sent = request.headers.get(ACCOUNT_HEADER)?.trim().toLowerCase();
  if (sent === accountId.toLowerCase()) return;
  if (isLoginRequest(new URL(request.url).pathname)) return;
  throw new AppError('ACCOUNT_SWITCHED');
}

/**
 * Every customer endpoint: CSRF check on state-changing methods, session from the HttpOnly cookie with the
 * idle timeout (RULE-065; requests a tab sends by itself do not extend it, SEC-082), the forced password change (CR-017
 * RULE-096), the per-session rate limit, then (CR-020 C1) the account context for every tenant query of the request (ADR-022 §2), the `X-Account-Id` check
 * (EC-184) and the account state guard for writes (ADR-032 skeleton).
 */
export async function requireOwner(request: Request, options: OwnerOptions = {}): Promise<SessionUser> {
  const c = container();
  assertCsrf(request, appOrigin(request, c.env.NEXT_PUBLIC_APP_URL));
  const url = new URL(request.url);
  const user = await c.auth.authenticate(readCookie(request, SESSION_COOKIE), {
    background: !countsAsActivity(request.method, url),
  });
  if (!options.allowWhilePasswordChangeRequired) c.auth.assertPasswordChangeNotRequired(user);
  const { bucket, rule } = options.rateLimit ?? { bucket: 'default', rule: RATE_LIMITS.default };
  await enforceRateLimit(c.globalDb, `session:${user.sessionId}:${bucket}`, rule, c.clock);
  if (!options.openedByBrowser) assertAccountHeader(request, user.accountId);
  setRequestAccountContext({ userId: user.userId, accountId: user.accountId, actor: 'member' });
  if (needsWritableAccount(request.method, url.pathname)) {
    assertAccountWritable(await currentAccountState(c.db));
  }
  return user;
}
