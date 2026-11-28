/** Helpers for reading request metadata at the HTTP boundary. */

export const USER_AGENT_MAX = 120;

/** Client IP from the platform proxy headers (Vercel sets x-forwarded-for). Used only in hashed form. */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  const first = forwarded?.split(',')[0]?.trim();
  return first || request.headers.get('x-real-ip')?.trim() || 'unknown';
}

/** User agent truncated to 120 characters (data-model.md activity_log.user_agent). */
export function userAgent(request: Request): string | null {
  const ua = request.headers.get('user-agent');
  return ua ? ua.slice(0, USER_AGENT_MAX) : null;
}

/** Reads one cookie value from the Cookie header. */
export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) {
      const raw = part.slice(index + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return undefined;
}

/** The app's public origin: NEXT_PUBLIC_APP_URL when set, else the request's own origin. */
export function appOrigin(request: Request, configuredUrl: string | undefined): string {
  return configuredUrl ? new URL(configuredUrl).origin : new URL(request.url).origin;
}

/**
 * Reads a request body as UTF-8 text, at most `maxBytes` bytes (SEC-003, TD-052). Returns null as soon as the
 * declared or actual size passes the cap, without reading the rest of the stream into memory.
 */
export async function readTextCapped(request: Request, maxBytes: number): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? '');
  if (Number.isFinite(declared) && declared > maxBytes) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    parts.push(value);
  }
  return new TextDecoder('utf-8').decode(Buffer.concat(parts));
}
