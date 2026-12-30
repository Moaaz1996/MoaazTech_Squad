import { createRemoteJWKSet, customFetch, jwtVerify, errors } from 'jose';

/**
 * Who calls the webhook (ADR-050, SEC-105). Microsoft's bot service signs each request with a key it publishes; the claims
 * name its service, our app, the time and the address that answers go to. Everything is checked before the body is used.
 */
export const BOT_ISSUER = 'https://api.botframework.com';
const KEYS = 'https://login.botframework.com/v1/.well-known/keys';
const DAY = 24 * 60 * 60_000;

export interface VerifierConfig {
  appId: string;
  fetch: typeof fetch;
  now: () => Date;
  /** Test-only origin replacing Microsoft's addresses (e2e fake). */
  upstreamOrigin?: string;
}

export type Verified = { ok: true; serviceUrl: string } | { ok: false; retry: boolean };

export class TeamsVerifier {
  private readonly keys: ReturnType<typeof createRemoteJWKSet>;

  constructor(private readonly config: VerifierConfig) {
    const url = config.upstreamOrigin ? `${config.upstreamOrigin}/botframework/keys` : KEYS;
    this.keys = createRemoteJWKSet(new URL(url), {
      cacheMaxAge: DAY,
      [customFetch]: (input, init) => config.fetch(input, init as RequestInit),
    });
  }

  /** `retry`: the keys could not be read, so the caller asks Microsoft to deliver the message again. */
  async verify(authorization: string | null): Promise<Verified> {
    const token = /^Bearer (\S+)$/u.exec(authorization ?? '')?.[1];
    if (!token) return { ok: false, retry: false };
    try {
      const { payload, protectedHeader } = await jwtVerify(token, this.keys, {
        algorithms: ['RS256'],
        issuer: BOT_ISSUER,
        audience: this.config.appId,
        clockTolerance: 300,
        currentDate: this.config.now(),
        requiredClaims: ['exp', 'serviceurl'],
      });
      const key = this.keys.jwks()?.keys.find((k) => k.kid === protectedHeader.kid);
      const endorsed = (key as { endorsements?: unknown } | undefined)?.endorsements;
      if (Array.isArray(endorsed) && !endorsed.includes('msteams')) return { ok: false, retry: false };
      return typeof payload.serviceurl === 'string'
        ? { ok: true, serviceUrl: payload.serviceurl }
        : { ok: false, retry: false };
    } catch (error) {
      const known = error instanceof errors.JOSEError && !(error instanceof errors.JWKSTimeout);
      // jose reports a failed download of the keys as its general error.
      return { ok: false, retry: !known || error.code === 'ERR_JOSE_GENERIC' };
    }
  }
}
