/**
 * CR-020 C2 (ADR-038 §2, SEC-082, W-C2e): which requests keep a session awake. Shared by the server (which decides)
 * and by the page (which only shows the warning two minutes before the end).
 *
 * Every request counts as activity except this closed list: the requests an open tab sends by itself (live-update
 * token, the unread number, the status of something that is being prepared). They are answered while the session is
 * live and never move its idle deadline, so a tab nobody uses ends after 30 minutes. No header can change this.
 */
interface BackgroundRequest {
  method: 'GET' | 'POST';
  path: RegExp;
  /** The person asked when this query parameter is present (older messages of a conversation). */
  unlessQuery?: string;
}

const ID = '[^/]+';

export const BACKGROUND_REQUESTS: readonly BackgroundRequest[] = [
  { method: 'POST', path: /^\/api\/v1\/realtime\/token$/u },
  { method: 'GET', path: /^\/api\/v1\/notifications$/u },
  { method: 'GET', path: /^\/api\/v1\/channels$/u },
  { method: 'GET', path: new RegExp(`^/api/v1/threads/${ID}/messages$`, 'u'), unlessQuery: 'cursor' },
  { method: 'GET', path: new RegExp(`^/api/v1/meetings/${ID}$`, 'u') },
  { method: 'GET', path: new RegExp(`^/api/v1/privacy/exports/${ID}$`, 'u') },
];

export function countsAsActivity(method: string, url: URL): boolean {
  const verb = method.toUpperCase();
  return !BACKGROUND_REQUESTS.some(
    (r) =>
      r.method === verb &&
      r.path.test(url.pathname) &&
      (r.unlessQuery === undefined || !url.searchParams.has(r.unlessQuery)),
  );
}

/** The page warns this long before the idle deadline (ADR-038 §2). */
export const IDLE_WARNING_MS = 2 * 60 * 1000;

/** The browser's own clock of the session, shared by the tabs of one browser (`localStorage`). */
export const LAST_ACTIVITY_KEY = 'msq_last_activity';
/** While the person really types or clicks, the page tells the server at most this often. */
export const IDLE_PING_MS = 5 * 60 * 1000;

export type IdlePhase = 'awake' | 'warning' | 'ended';

/** What the page shows: nothing, the warning, or the end. The server decides by itself in every case. */
export function idlePhase(lastActivity: number, now: number, idleMs: number): IdlePhase {
  const left = lastActivity + idleMs - now;
  if (left <= 0) return 'ended';
  return left <= Math.min(IDLE_WARNING_MS, idleMs / 2) ? 'warning' : 'awake';
}

/** Real input keeps the session awake only when the server has not heard from this browser for a while. */
export function needsPing(lastActivity: number, now: number, idleMs: number): boolean {
  return now - lastActivity >= Math.min(IDLE_PING_MS, idleMs / 4);
}
