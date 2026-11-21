/**
 * Fake AI provider and OpenRouter endpoints for tests (no network). Behaviour is chosen by the API key:
 *   keys starting "sk-valid" → 200; "sk-revoked" → 401; "sk-nocredit" → 402 / 429 insufficient_quota;
 *   "sk-busy" → 429; "sk-down" → network error. OpenRouter: code "good-code" → key "sk-valid-openrouter".
 */
export interface UpstreamCall {
  url: string;
  method: string;
}

function keyFrom(headers: Headers): string {
  return (
    headers.get('x-api-key') ??
    headers.get('x-goog-api-key') ??
    headers.get('authorization')?.replace(/^Bearer\s+/i, '') ??
    ''
  );
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export function upstreamResponse(
  url: string,
  method: string,
  headers: Headers,
  body: string | null,
): Response {
  const path = new URL(url).pathname;
  if (path.endsWith('/api/v1/auth/keys') && method === 'POST') {
    const parsed = JSON.parse(body ?? '{}') as { code?: string; code_verifier?: string };
    return parsed.code === 'good-code' && parsed.code_verifier
      ? json(200, { key: 'sk-valid-openrouter-key-9Zq1' })
      : json(403, { error: { message: 'Invalid code' } });
  }
  const key = keyFrom(headers);
  if (key.startsWith('sk-down')) throw new TypeError('fetch failed');
  if (key.startsWith('sk-revoked'))
    return json(401, { error: { message: `Invalid API key provided: ${key}` } });
  if (key.startsWith('sk-nocredit')) {
    return path.endsWith('/key')
      ? json(200, { data: { limit_remaining: 0 } })
      : json(429, { error: { code: 'insufficient_quota', message: 'You exceeded your current quota' } });
  }
  if (key.startsWith('sk-busy')) return json(429, { error: { message: 'Rate limit reached' } });
  if (key.startsWith('sk-valid'))
    return path.endsWith('/key') ? json(200, { data: { limit_remaining: null } }) : json(200, { data: [] });
  return json(401, { error: { message: 'Unauthorized' } });
}

export function createFakeFetch(calls: UpstreamCall[] = []): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    calls.push({ url, method });
    return upstreamResponse(
      url,
      method,
      new Headers(init?.headers),
      (init?.body as string | undefined) ?? null,
    );
  }) as typeof fetch;
}
