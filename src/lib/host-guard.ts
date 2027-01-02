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
  /** CR-020 C3: on a deployment without the two hosts the admin portal does not exist (customers are served as before). */
  deployed?: boolean;
}

export type HostDecision = 'serve' | 'not_found';

/** Staff routes (admin portal pages, the set-up link and the admin / staff API, ADR-038 §1). Everything else is a customer route. */
const STAFF_API = ['/api/v1/admin', '/api/v1/staff'];
const STAFF_PAGE = /^\/(?:(?:ar|en)\/)?(?:admin|setup)(?:\/|$)/u;

export function isStaffRoute(pathname: string): boolean {
  if (STAFF_PAGE.test(pathname)) return true;
  return STAFF_API.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

const ID = '[^/]+';
/**
 * CR-028 (ADR-045 §3, R-49): the closed list of customer requests that the admin host serves too, for the workspace of the
 * platform owner. Everything else of the customer API stays `404` there. On the admin host the staff session decides
 * (`_server/workspace.ts`); a customer cookie is never read.
 */
const WORKSPACE_API: readonly (readonly [methods: string, path: string])[] = [
  ['GET POST', 'threads'],
  ['GET PATCH DELETE', `threads/${ID}`],
  ['GET POST', `threads/${ID}/messages`],
  ['POST', `threads/${ID}/restore`],
  ['POST', `threads/${ID}/turns/${ID}/stop`],
  ['PUT', `messages/${ID}/rating`],
  ['POST', `messages/${ID}/retry`],
  ['GET', 'documents'],
  ['POST', 'documents/upload-url'],
  ['GET DELETE', `documents/${ID}`],
  ['POST', `documents/${ID}/complete`],
  ['GET PUT', `documents/${ID}/access`],
  ['GET POST', 'kb/items'],
  ['POST', 'kb/items/from-document'],
  ['GET PATCH DELETE', `kb/items/${ID}`],
  ['GET', 'kb/proposals'],
  ['POST', 'kb/proposals/bulk-decision'],
  ['POST', `kb/proposals/${ID}/(?:decision|answer)`],
  ['POST', 'kb/unavailable-agents'],
  ['GET', 'agents'],
  ['GET', `agents/${ID}`],
  ['GET', 'agenda/today'],
  ['GET', 'day-cards'],
  ['GET DELETE', `day-cards/${ID}`],
  ['POST', `day-cards/${ID}/confirm`],
  ['GET POST', 'tasks'],
  ['PATCH DELETE', `tasks/${ID}`],
  ['GET POST', 'reminders'],
  ['POST', 'reminders/parse'],
  ['PATCH DELETE', `reminders/${ID}`],
  ['POST', `reminders/${ID}/actions`],
  ['GET', 'notifications'],
  ['POST', 'notifications/read-all'],
  ['POST', `notifications/${ID}/read`],
  ['POST', 'realtime/token'],
  ['POST', 'speech/transcriptions'],
  // "Undo" after a delete, the Trash of the Knowledge tabs, and the notice before the first text goes to an AI provider.
  ['GET', 'trash'],
  ['POST', `trash/${ID}/${ID}/restore`],
  ['DELETE', `trash/${ID}/${ID}`],
  ['POST', 'trash/(?:restore|delete)'],
  ['POST', 'privacy/data-transfer-acknowledgements'],
];
const WORKSPACE_ROUTES = WORKSPACE_API.map(([methods, path]) => ({
  methods: methods.split(' '),
  path: new RegExp(`^/api/v1/${path}$`, 'u'),
}));

export function isWorkspaceRoute(method: string, pathname: string): boolean {
  const verb = method.toUpperCase();
  return WORKSPACE_ROUTES.some((r) => r.methods.includes(verb) && r.path.test(pathname));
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
  method = 'GET',
): HostDecision {
  const appHost = normaliseHost(config.appHost);
  const adminHost = normaliseHost(config.adminHost);
  if (!appHost || !adminHost) {
    // Guard off until both hosts are configured. The portal is opened only on its own host (SEC-066, SEC-081).
    return config.deployed && isStaffRoute(pathname) ? 'not_found' : 'serve';
  }
  const current = normaliseHost(host);
  if (current === appHost) return isStaffRoute(pathname) ? 'not_found' : 'serve';
  if (current === adminHost)
    return isStaffRoute(pathname) || isWorkspaceRoute(method, pathname) ? 'serve' : 'not_found';
  return 'not_found'; // unknown host, Vercel preview host, IP address
}

/** CR-028 (ADR-045 §2): the host decides whose session counts. False while the two hosts are not configured. */
export function isAdminHost(config: HostConfig, host: string | null | undefined): boolean {
  const adminHost = normaliseHost(config.adminHost);
  return Boolean(config.appHost && adminHost) && normaliseHost(host) === adminHost;
}

/** The two hosts from the environment (read per call so tests and the edge runtime see the current values). */
export function hostConfigFromEnv(env: Record<string, string | undefined> = process.env): HostConfig {
  return { appHost: env.APP_HOST, adminHost: env.ADMIN_HOST, deployed: Boolean(env.VERCEL_ENV) };
}

/** CR-020 C3: the bare address of the admin host opens the portal (`/`, `/ar`, `/en`). */
export function adminHomePath(
  config: HostConfig,
  host: string | null | undefined,
  pathname: string,
): string | null {
  const adminHost = normaliseHost(config.adminHost);
  if (!config.appHost || !adminHost || normaliseHost(host) !== adminHost) return null;
  const match = /^\/(ar|en)?\/?$/u.exec(pathname);
  if (!match) return null;
  return match[1] ? `/${match[1]}/admin` : '/admin';
}
