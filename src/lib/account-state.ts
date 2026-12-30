import type { Db } from './db/types';
import { AppError } from './errors';

/**
 * CR-020 C1: the account state guard (ADR-032, RULE-119..RULE-123). One state per account; one guard before every write.
 * C1 checks it in the session guard for state-changing requests; since C3 the account also needs a live subscription
 * (RULE-132, ADR-040 §4); an account or a login that is being deleted has its own short lists below. The database has the same rule as a second wall
 * (restrictive `*_account_writable_*` policies, `app.account_writable()`).
 */
export type AccountState = 'read_only' | 'active' | 'deactivated' | 'deleting';

const STATE_ERRORS = {
  read_only: 'ACCOUNT_READ_ONLY',
  deactivated: 'ACCOUNT_DEACTIVATED',
  deleting: 'ACCOUNT_DELETING',
} as const;

/** The state of an account and whether its trial or plan is running, read from the database on every request (SEC-084). */
export interface AccountAccess {
  state: AccountState;
  live: boolean;
}

/** Refuses a write unless the account is `active` with a live subscription, with the message of its state. */
export function assertAccountWritable(access: AccountAccess | null | undefined): void {
  const state = access?.state;
  if (state === 'active') {
    if (access?.live) return;
    throw new AppError('SUBSCRIPTION_INACTIVE');
  }
  if (state && state in STATE_ERRORS) throw new AppError(STATE_ERRORS[state as keyof typeof STATE_ERRORS]);
  // No state means the account cannot be opened in this context (EC-185).
  throw new AppError('MEMBERSHIP_ENDED');
}

/**
 * Requests that stay allowed in every state (ADR-032: reading, export, profile, security and leaving). A closed
 * list of path prefixes under `/api/v1`; anything else that changes state needs an `active` account.
 */
export const STATE_GUARD_EXEMPT_PREFIXES = [
  '/api/v1/auth',
  '/api/v1/me',
  '/api/v1/privacy/exports',
  '/api/v1/account/leave',
  '/api/v1/account/delete',
  '/api/v1/account/restore',
] as const;
/** CR-020 C2b: single requests under a prefix that is otherwise closed (cancelling an invitation takes something back). */
const STATE_GUARD_EXEMPT_REQUESTS = [
  { method: 'DELETE', path: /^\/api\/v1\/account\/invitations\/[^/]+$/ },
  // RULE-154: a person can always disconnect an app and discard a card, also without a plan.
  { method: 'DELETE', path: /^\/api\/v1\/(apps|app-actions)\/[^/]+$/ },
  // The route checks the state itself unless only the member's own language, time zone or appearance changes.
  { method: 'PATCH', path: /^\/api\/v1\/settings$/ },
];

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** RULE-121: the owner of an account that is being deleted restores it, or downloads an export that was ready before. */
export function allowedWhileAccountDeleting(method: string, pathname: string): boolean {
  if (pathname === '/api/v1/me' || /^\/api\/v1\/(me|auth)\//.test(pathname)) return true;
  if (pathname === '/api/v1/account/restore') return true;
  return (
    SAFE_METHODS.has(method.toUpperCase()) &&
    (pathname === '/api/v1/account' || /^\/api\/v1\/privacy\/exports\/[^/]+$/.test(pathname))
  );
}

/** RULE-122: with a login that is being deleted a person sees the own profile, restores the login or signs out. */
export function allowedWhileLoginDeleting(method: string, pathname: string): boolean {
  if (pathname === '/api/v1/me') return SAFE_METHODS.has(method.toUpperCase());
  return pathname === '/api/v1/me/restore-login' || pathname === '/api/v1/auth/sign-out';
}

export function needsWritableAccount(method: string, pathname: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  if (STATE_GUARD_EXEMPT_REQUESTS.some((r) => r.method === method.toUpperCase() && r.path.test(pathname)))
    return false;
  return !STATE_GUARD_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** The current context's account (tenant connection; null when it cannot be opened). */
export async function currentAccountAccess(db: Db): Promise<AccountAccess | null> {
  const [row] = await db.query<AccountAccess>(`select state, live from app.current_account_access()`);
  return row ?? null;
}

/**
 * EC-233: true when work was due while the account could not act (waiting, deactivated or its plan had ended). Such work is
 * not made up for; it goes on with the next due time.
 */
export async function dueWhilePaused(db: Db, due: Date): Promise<boolean> {
  const [row] = await db.query<{ paused: boolean }>(
    `select coalesce(acting_since > $1, false) as paused from app.current_account_access()`,
    [due],
  );
  return row?.paused ?? false;
}
