import { assertRole, neededRole } from '@/lib/account-role';
import {
  allowedWhileAccountDeleting,
  allowedWhileLoginDeleting,
  assertAccountWritable,
  currentAccountAccess,
  needsWritableAccount,
} from '@/lib/account-state';
import { SESSION_COOKIE } from '@/lib/cookies';
import { assertCsrf } from '@/lib/csrf';
import { setRequestAccountContext } from '@/lib/db/context';
import { AppError } from '@/lib/errors';
import { hostConfigFromEnv, isAdminHost } from '@/lib/host-guard';
import { enforceRateLimit, RATE_LIMITS, type RateLimitRule } from '@/lib/rate-limit';
import { appOrigin, clientIp, readCookie, userAgent } from '@/lib/request';
import { countsAsActivity } from '@/lib/session-activity';
import type { LoginUser, RequestMeta, SessionUser } from '@/modules/auth';

import { container } from './container';
import { workspaceRequest } from './workspace';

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
 * CR-020 C2b (TC-400): a request about the login itself, which needs no open account (the profile, the account menu, a new
 * account, the switch, an invitation, sign-out and the own password). No account context is set, so a tenant query of
 * such a route fails closed.
 */
export async function requireLogin(request: Request, options: OwnerOptions = {}): Promise<LoginUser> {
  // CR-028 (ADR-045 §2): the customer cookie counts on the customer host only.
  if (isPortal(request)) throw new AppError('NOT_FOUND');
  const c = container();
  assertCsrf(request, appOrigin(request, c.env.NEXT_PUBLIC_APP_URL));
  const user = await c.auth.authenticateLogin(readCookie(request, SESSION_COOKIE), {
    background: !countsAsActivity(request.method, new URL(request.url)),
  });
  if (user.loginDeleteAfter && !allowedWhileLoginDeleting(request.method, new URL(request.url).pathname))
    throw new AppError('LOGIN_DELETING');
  if (!options.allowWhilePasswordChangeRequired) c.auth.assertPasswordChangeNotRequired(user);
  const { bucket, rule } = options.rateLimit ?? { bucket: 'default', rule: RATE_LIMITS.default };
  await enforceRateLimit(c.globalDb, `session:${user.sessionId}:${bucket}`, rule, c.clock);
  return user;
}

const isPortal = (request: Request) =>
  isAdminHost(hostConfigFromEnv(), request.headers.get('host') ?? new URL(request.url).host);

/**
 * CR-028 (ADR-045 §2): the same endpoints in the portal. The staff session, the platform owner and the workspace are read
 * again on every request; the rest is as for a customer.
 */
async function requireWorkspace(request: Request, options: OwnerOptions): Promise<SessionUser> {
  const user = await workspaceRequest(request, options.rateLimit);
  assertAccountHeader(request, user.accountId);
  if (needsWritableAccount(request.method, new URL(request.url).pathname))
    assertAccountWritable(await currentAccountAccess(container().db));
  return user;
}

/**
 * Every customer endpoint: CSRF check on state-changing methods, session from the HttpOnly cookie with the
 * idle timeout (RULE-065; requests a tab sends by itself do not extend it, SEC-082), the forced password change (CR-017
 * RULE-096), the per-session rate limit, then (CR-020 C1) the account context for every tenant query of the request (ADR-022 §2), the `X-Account-Id` check
 * (EC-184), what the member's role allows (RULE-107) and the guard of the account state and subscription for writes (ADR-032, ADR-040).
 */
export async function requireOwner(request: Request, options: OwnerOptions = {}): Promise<SessionUser> {
  if (isPortal(request)) return requireWorkspace(request, options);
  const c = container();
  const url = new URL(request.url);
  const login = await requireLogin(request, options);
  // CR-020 C1 (EC-185, RULE-109): the database decided whether this login may still open the session's account.
  const user = c.auth.withAccount(login);
  if (!options.openedByBrowser) assertAccountHeader(request, user.accountId);
  setRequestAccountContext({ userId: user.userId, accountId: user.accountId, actor: 'member' });
  if (user.accountDeleteAfter && !allowedWhileAccountDeleting(request.method, url.pathname))
    throw new AppError('ACCOUNT_DELETING');
  assertRole(user.role, neededRole(request.method, url.pathname));
  if (needsWritableAccount(request.method, url.pathname)) {
    assertAccountWritable(await currentAccountAccess(c.db));
  }
  return user;
}

/**
 * CR-024 (RULE-148, EC-287): the agenda, notes, tasks and reminders belong to the Coordinator. An account that did not
 * choose it keeps what it had, but cannot read or change it here.
 */
export async function requireCoordinator(request: Request, options: OwnerOptions = {}): Promise<SessionUser> {
  const user = await requireOwner(request, options);
  if (!(await container().agents.hasCoordinator(user.accountId)))
    throw new AppError('COORDINATOR_NOT_AVAILABLE');
  return user;
}
