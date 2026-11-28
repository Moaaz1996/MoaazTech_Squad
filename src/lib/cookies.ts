/**
 * Session cookie (api-documentation.md §1): HttpOnly, Secure, SameSite=Lax, whole site. The `__Host-` prefix
 * (CR-007 D-3, TD-059, SEC-010) makes the browser refuse it unless it is Secure, has `Path=/` and no `Domain`, so
 * no sibling subdomain can set or shadow it. Sessions under the old name `msq_session` simply sign in again.
 */
export const SESSION_COOKIE = '__Host-msq_session';

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
