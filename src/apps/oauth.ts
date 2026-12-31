import { z } from 'zod';

import { AppProviderError, refusalOf, type ProviderConfig, type Tokens } from '@/modules/apps';

const tokenSchema = z.looseObject({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().default(''),
  id_token: z.string().optional(),
});

/** Reads the id token that came straight from the provider over TLS (OpenID Connect Core §3.1.3.7 allows this without its signature). */
function claims(idToken: string | undefined): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(idToken?.split('.')[1] ?? '', 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
  } catch {
    return {};
  }
}
const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

/** The token endpoint of both providers. The answer and the keys never reach a log. */
export async function tokenRequest(
  config: ProviderConfig,
  url: string,
  fields: Record<string, string>,
  personId: (claims: Record<string, unknown>) => string | null,
): Promise<Tokens> {
  let res: Response;
  let body: unknown;
  try {
    res = await config.fetch(url, {
      method: 'POST',
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        ...fields,
      }),
      signal: AbortSignal.timeout(config.timeoutMs ?? 10_000),
      cache: 'no-store',
      redirect: 'error',
    });
    body = await res.json();
  } catch {
    throw new AppProviderError('unavailable');
  }
  if (!res.ok) {
    // EC-292: the person or their company withdrew the access, or it expired. A wrong setting of ours is not the person's fault.
    const error = (body as { error?: unknown } | null)?.error;
    const ended = ['invalid_grant', 'interaction_required', 'consent_required'].includes(String(error));
    throw new AppProviderError(ended ? 'reconnect' : 'unavailable');
  }
  const parsed = tokenSchema.safeParse(body);
  if (!parsed.success) throw new AppProviderError('unavailable');
  const who = claims(parsed.data.id_token);
  const id = personId(who);
  const address = text(who.email) ?? text(who.preferred_username);
  return {
    accessToken: parsed.data.access_token,
    refreshToken: parsed.data.refresh_token ?? null,
    scopes: parsed.data.scope.split(/\s+/u).filter(Boolean),
    person: id && address ? { id: id.slice(0, 300), address: address.slice(0, 320) } : null,
  };
}

/** Google may send its one answer as a stream of events; the last one holds it. */
const lastEvent = (raw: string) =>
  raw
    .replace(/\r\n?/gu, '\n')
    .split(/\n{2,}/u)
    .map((part) => [...part.matchAll(/^data: ?(.*)$/gmu)].map((m) => m[1]).join('\n'))
    .filter(Boolean)
    .at(-1) ?? '';

/** One call with the access key. Only `safe` calls may be repeated by the caller: a changing one without an answer is unclear. */
export async function apiRequest(
  config: ProviderConfig,
  url: string,
  init: RequestInit & { headers: Record<string, string> },
  safe: boolean,
  timeoutMs = config.timeoutMs ?? 10_000,
): Promise<{ status: number; body: unknown }> {
  try {
    const res = await config.fetch(url, {
      ...init,
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
      redirect: 'error',
    });
    const raw = await res.text();
    if (res.status >= 500 && !safe) throw new AppProviderError('unavailable', false);
    if (res.status === 401) throw new AppProviderError('reconnect');
    if (res.status === 404 || res.status === 410) throw new AppProviderError('not_found');
    if (res.status === 429 || res.status >= 500) throw new AppProviderError('unavailable');
    if (!res.ok) throw new AppProviderError('refused', true, refusalOf(res.status, raw));
    return {
      status: res.status,
      body: raw ? JSON.parse(/^(event|data|id):/u.test(raw) ? lastEvent(raw) : raw) : null,
    };
  } catch (error) {
    if (error instanceof AppProviderError) throw error;
    throw new AppProviderError('unavailable', safe);
  }
}

/** A file of up to 25 MB takes longer than a list. */
export const DOWNLOAD_TIMEOUT_MS = 45_000;

/** Reads an answer and stops as soon as it is bigger than allowed, whatever its header says. */
export async function readLimited(res: Response, maxBytes: number): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of (res.body ?? []) as AsyncIterable<Uint8Array>) {
    size += part.byteLength;
    if (size > maxBytes) throw new AppProviderError('too_large');
    parts.push(part);
  }
  return Buffer.concat(parts);
}
