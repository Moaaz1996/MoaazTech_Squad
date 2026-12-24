import type { Db } from './db/types';
import { AppError } from './errors';

/**
 * CR-020 C1: the account state guard skeleton (ADR-032, RULE-119..RULE-123). One state per account; one guard
 * before every write. C1 checks it in the session guard for state-changing requests; C7 adds the per-route
 * exceptions of every state and C3 the subscription check. The database has the same rule as a second wall
 * (restrictive `*_account_writable_*` policies, `app.account_writable()`).
 */
export type AccountState = 'read_only' | 'active' | 'deactivated' | 'deleting';

const STATE_ERRORS = {
  read_only: 'ACCOUNT_READ_ONLY',
  deactivated: 'ACCOUNT_DEACTIVATED',
  deleting: 'ACCOUNT_DELETING',
} as const;

/** Refuses a write unless the account is `active`, with the message of its state. */
export function assertAccountWritable(state: AccountState | null | undefined): void {
  if (state === 'active') return;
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
] as const;
/** CR-020 C2b: single requests under a prefix that is otherwise closed (cancelling an invitation takes something back). */
const STATE_GUARD_EXEMPT_REQUESTS = [
  { method: 'DELETE', path: /^\/api\/v1\/account\/invitations\/[^/]+$/ },
  // The route checks the state itself unless only the member's own language, time zone or appearance changes.
  { method: 'PATCH', path: /^\/api\/v1\/settings$/ },
];

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function needsWritableAccount(method: string, pathname: string): boolean {
  if (SAFE_METHODS.has(method.toUpperCase())) return false;
  if (STATE_GUARD_EXEMPT_REQUESTS.some((r) => r.method === method.toUpperCase() && r.path.test(pathname)))
    return false;
  return !STATE_GUARD_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** The state of the current context's account (tenant connection; null when it cannot be opened). */
export async function currentAccountState(db: Db): Promise<AccountState | null> {
  const [row] = await db.query<{ state: AccountState | null }>(
    `select app.account_state((select app.current_account())) as state`,
  );
  return row?.state ?? null;
}
