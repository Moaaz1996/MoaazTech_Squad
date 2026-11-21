/** Session cookie (api-documentation.md §1): HttpOnly, Secure, SameSite=Lax, whole site. */
export const SESSION_COOKIE = 'msq_session';

export function sessionCookie(token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}
