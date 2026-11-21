import { createHash } from 'node:crypto';

import { randomToken } from '@/lib/crypto/hash';

/**
 * OpenRouter one-click connect with OAuth PKCE, S256 (API-016/017, ADR-010).
 * Auth URL: https://openrouter.ai/auth?callback_url=…&code_challenge=…&code_challenge_method=S256
 * Exchange: POST https://openrouter.ai/api/v1/auth/keys { code, code_verifier, code_challenge_method }
 */
export const OPENROUTER_ORIGIN = 'https://openrouter.ai';
export const PKCE_TTL_MS = 10 * 60 * 1000;

export function createVerifier(): string {
  return randomToken(48); // 64 base64url characters (RFC 7636: 43–128)
}

export function challengeFor(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

export function authUrl(callbackUrl: string, codeChallenge: string): string {
  const params = new URLSearchParams({
    callback_url: callbackUrl,
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
  });
  return `${OPENROUTER_ORIGIN}/auth?${params.toString()}`;
}

export type ExchangeResult = { ok: true; key: string } | { ok: false };

export async function exchangeCode(
  code: string,
  verifier: string,
  http: { fetch: typeof fetch; timeoutMs?: number; upstreamOrigin?: string },
): Promise<ExchangeResult> {
  const url = http.upstreamOrigin
    ? `${http.upstreamOrigin}/openrouter/api/v1/auth/keys`
    : `${OPENROUTER_ORIGIN}/api/v1/auth/keys`;
  try {
    const res = await http.fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
      signal: AbortSignal.timeout(http.timeoutMs ?? 10_000),
      cache: 'no-store',
      redirect: 'error',
    });
    if (!res.ok) return { ok: false };
    const body = (await res.json()) as { key?: unknown };
    return typeof body.key === 'string' && body.key.length >= 8 ? { ok: true, key: body.key } : { ok: false };
  } catch {
    return { ok: false };
  }
}
