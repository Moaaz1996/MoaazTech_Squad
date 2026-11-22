import type { AiProvider } from '@/modules/privacy';

/**
 * Key test before saving (RULE-051) and on demand (API-020): a minimal, free request (model list or key
 * info), never a generation. The key is sent only to the chosen provider and never logged or echoed.
 */
export type TestErrorCode = 'AI_KEY_REJECTED' | 'AI_OUT_OF_CREDIT' | 'AI_RATE_LIMITED' | 'AI_TIMEOUT';

export type KeyTestResult =
  { ok: true } | { ok: false; errorCode: TestErrorCode; providerMessage: string | null };

export interface KeyTestInput {
  provider: AiProvider;
  apiKey: string;
  baseUrl?: string | null;
}

export interface ProviderHttp {
  fetch: typeof fetch;
  timeoutMs?: number;
  /** Test-only origin replacing provider origins (e2e fakes); undefined in every deployment. */
  upstreamOrigin?: string;
}

interface Endpoint {
  url: string;
  headers: Record<string, string>;
}

export function endpointFor(input: KeyTestInput, upstreamOrigin?: string): Endpoint {
  const bearer = { authorization: `Bearer ${input.apiKey}` };
  let endpoint: Endpoint;
  switch (input.provider) {
    case 'anthropic':
      endpoint = {
        url: 'https://api.anthropic.com/v1/models',
        headers: { 'x-api-key': input.apiKey, 'anthropic-version': '2023-06-01' },
      };
      break;
    case 'openai':
      endpoint = { url: 'https://api.openai.com/v1/models', headers: bearer };
      break;
    case 'google':
      endpoint = {
        url: 'https://generativelanguage.googleapis.com/v1beta/models',
        headers: { 'x-goog-api-key': input.apiKey },
      };
      break;
    case 'groq':
      endpoint = { url: 'https://api.groq.com/openai/v1/models', headers: bearer };
      break;
    case 'openrouter':
      endpoint = { url: 'https://openrouter.ai/api/v1/key', headers: bearer };
      break;
    case 'openai_compatible':
      if (!input.baseUrl) throw new Error('baseUrl required');
      return { url: `${input.baseUrl.replace(/\/+$/, '')}/models`, headers: bearer };
  }
  if (upstreamOrigin) {
    const url = new URL(endpoint.url);
    endpoint = { ...endpoint, url: `${upstreamOrigin}/${input.provider}${url.pathname}` };
  }
  return endpoint;
}

const MAX_MESSAGE = 300;

/** Provider error text for the owner (RULE-051), truncated and with the key removed. */
export function providerMessage(body: unknown, apiKey: string): string | null {
  let text: string | null = null;
  if (typeof body === 'object' && body !== null) {
    const error = (body as { error?: unknown }).error;
    if (typeof error === 'string') text = error;
    else if (
      typeof error === 'object' &&
      error !== null &&
      typeof (error as { message?: unknown }).message === 'string'
    ) {
      text = (error as { message: string }).message;
    } else if (typeof (body as { message?: unknown }).message === 'string')
      text = (body as { message: string }).message;
  }
  if (!text) return null;
  if (apiKey.length >= 4) text = text.split(apiKey).join('[redacted]');
  return text.slice(0, MAX_MESSAGE);
}

function looksLikeNoCredit(body: unknown): boolean {
  const raw = JSON.stringify(body ?? '').toLowerCase();
  return raw.includes('insufficient_quota') || raw.includes('credit') || raw.includes('billing');
}

function looksLikeBadKey(body: unknown): boolean {
  const raw = JSON.stringify(body ?? '').toLowerCase();
  return (
    raw.includes('api key') || raw.includes('api_key') || raw.includes('invalid') || raw.includes('unauthor')
  );
}

export async function testApiKey(input: KeyTestInput, http: ProviderHttp): Promise<KeyTestResult> {
  const endpoint = endpointFor(input, http.upstreamOrigin);
  let res: Response;
  try {
    res = await http.fetch(endpoint.url, {
      method: 'GET',
      headers: { accept: 'application/json', ...endpoint.headers },
      signal: AbortSignal.timeout(http.timeoutMs ?? 10_000),
      cache: 'no-store',
      redirect: 'error',
    });
  } catch {
    return { ok: false, errorCode: 'AI_TIMEOUT', providerMessage: null };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  const message = providerMessage(body, input.apiKey);

  if (res.ok) {
    // OpenRouter reports remaining credit on its key endpoint.
    const remaining = (body as { data?: { limit_remaining?: unknown } } | null)?.data?.limit_remaining;
    if (input.provider === 'openrouter' && typeof remaining === 'number' && remaining <= 0) {
      return { ok: false, errorCode: 'AI_OUT_OF_CREDIT', providerMessage: message };
    }
    return { ok: true };
  }
  if (res.status === 401 || res.status === 403)
    return { ok: false, errorCode: 'AI_KEY_REJECTED', providerMessage: message };
  if (res.status === 402) return { ok: false, errorCode: 'AI_OUT_OF_CREDIT', providerMessage: message };
  if (res.status === 429) {
    return {
      ok: false,
      errorCode: looksLikeNoCredit(body) ? 'AI_OUT_OF_CREDIT' : 'AI_RATE_LIMITED',
      providerMessage: message,
    };
  }
  if (res.status === 400 && looksLikeBadKey(body)) {
    return { ok: false, errorCode: 'AI_KEY_REJECTED', providerMessage: message }; // e.g. Gemini "API key not valid"
  }
  if (res.status >= 400 && res.status < 500)
    return { ok: false, errorCode: 'AI_KEY_REJECTED', providerMessage: message };
  return { ok: false, errorCode: 'AI_TIMEOUT', providerMessage: message };
}
