/**
 * Session cookie (api-documentation.md §1): HttpOnly, Secure, SameSite=Lax, whole site. The `__Host-` prefix
 * (CR-007 D-3, TD-059, SEC-010) makes the browser refuse it unless it is Secure, has `Path=/` and no `Domain`, so
 * no sibling subdomain can set or shadow it. Sessions under the old name `msq_session` simply sign in again.
 */
export const SESSION_COOKIE = '__Host-msq_session';

/**
 * CR-020 C3 (ADR-038 §3): the staff session of the admin host. `SameSite=Strict`: no other site can open a signed-in
 * admin page. Host-only like the customer cookie, so neither host ever sees the other one's cookie.
 */
export const STAFF_COOKIE = '__Host-msq_staff';

export function staffCookie(token: string): string {
  return `${STAFF_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}

export function clearedStaffCookie(): string {
  return `${STAFF_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
