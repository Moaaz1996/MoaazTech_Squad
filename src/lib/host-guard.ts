/**
 * CR-020 C1, ADR-038 §1: the customer host (`APP_HOST`) and the admin host (`ADMIN_HOST`). The request `Host` is
 * compared with the two configured hosts before routing; any other host, a staff route on the customer host and a
 * customer route on the admin host answer `404` (no hint that the route exists elsewhere). Host names are
 * configuration, never hard-coded. Without both variables (local development, staging before its cut-over) the
 * guard is off and every route is served as before.
 */
export interface HostConfig {
  appHost?: string;
  adminHost?: string;
}

export type HostDecision = 'serve' | 'not_found';

/** Staff routes (admin portal pages and the admin / staff API, ADR-038 §1). Everything else is a customer route. */
const STAFF_API = ['/api/v1/admin', '/api/v1/staff'];
const STAFF_PAGE = /^\/(?:(?:ar|en)\/)?admin(?:\/|$)/u;

export function isStaffRoute(pathname: string): boolean {
  if (STAFF_PAGE.test(pathname)) return true;
  return STAFF_API.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** `Host` header without the port, lower case (`App.Example.test:443` → `app.example.test`). */
export function normaliseHost(host: string | null | undefined): string | null {
  if (!host) return null;
  const trimmed = host.trim().toLowerCase();
  if (trimmed.startsWith('[')) return trimmed; // IPv6 literal: never one of the configured names
  const name = trimmed.replace(/:\d+$/u, '');
  return name.length > 0 ? name : null;
}

export function hostDecision(
  config: HostConfig,
  host: string | null | undefined,
  pathname: string,
): HostDecision {
  const appHost = normaliseHost(config.appHost);
  const adminHost = normaliseHost(config.adminHost);
  if (!appHost || !adminHost) return 'serve'; // guard off until both hosts are configured
  const current = normaliseHost(host);
  if (current === appHost) return isStaffRoute(pathname) ? 'not_found' : 'serve';
  if (current === adminHost) return isStaffRoute(pathname) ? 'serve' : 'not_found';
  return 'not_found'; // unknown host, Vercel preview host, IP address
}

/** The two hosts from the environment (read per call so tests and the edge runtime see the current values). */
export function hostConfigFromEnv(env: Record<string, string | undefined> = process.env): HostConfig {
  return { appHost: env.APP_HOST, adminHost: env.ADMIN_HOST };
}
