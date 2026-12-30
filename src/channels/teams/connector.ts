import { z } from 'zod';

/**
 * Small client of Microsoft's bot service (ADR-050): a key for our own app, and post, change and delete of one message.
 * The address comes from the person's own message, so it is checked again here: our key only goes to hosts on the list.
 */
export interface ConnectorConfig {
  appId: string;
  appSecret: string;
  tenantId: string;
  fetch: typeof fetch;
  now: () => Date;
  /** Test-only origin replacing Microsoft's addresses (e2e fake). */
  upstreamOrigin?: string;
  timeoutMs?: number;
}

export type ConnectorResult =
  | { ok: true; id: string | null }
  | { ok: false; kind: 'rate_limited'; retryAfterMs: number }
  | { ok: false; kind: 'retryable' }
  | { ok: false; kind: 'permanent'; code: 'CHANNEL_BLOCKED' | 'DELIVERY_FAILED' };

/** Hosts that may get our key (SEC-105). */
const HOSTS: ReadonlySet<string> = new Set(['smba.trafficmanager.net']);

export function allowedServiceUrl(value: string): URL | null {
  const url = URL.canParse(value) ? new URL(value) : null;
  return url && url.protocol === 'https:' && !url.port && !url.username && HOSTS.has(url.hostname)
    ? url
    : null;
}

const keySchema = z.looseObject({ access_token: z.string().min(1), expires_in: z.number() });
const sentSchema = z.looseObject({ id: z.string().optional() });

export class TeamsConnector {
  private key: { value: string; until: number } | null = null;

  constructor(private readonly config: ConnectorConfig) {}

  private request(url: string, init: RequestInit): Promise<Response> {
    const signal = AbortSignal.timeout(this.config.timeoutMs ?? 10_000);
    return this.config.fetch(url, { ...init, signal, cache: 'no-store', redirect: 'error' });
  }

  private async accessKey(): Promise<string | null> {
    const now = this.config.now().getTime();
    if (this.key && this.key.until > now) return this.key.value;
    const { appId, appSecret, tenantId, upstreamOrigin } = this.config;
    const origin = upstreamOrigin ? `${upstreamOrigin}/botframework` : 'https://login.microsoftonline.com';
    const res = await this.request(`${origin}/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'client_credentials',
        client_id: appId,
        client_secret: appSecret,
        scope: 'https://api.botframework.com/.default',
      }),
    });
    const parsed = keySchema.safeParse(await res.json().catch(() => null));
    if (!res.ok || !parsed.success) return null;
    // Five minutes before its end a new one is taken.
    this.key = { value: parsed.data.access_token, until: now + (parsed.data.expires_in - 300) * 1000 };
    return this.key.value;
  }

  async call(
    method: 'POST' | 'PUT' | 'DELETE',
    address: { serviceUrl: string; conversationId: string },
    activityId: string | null,
    body?: object,
  ): Promise<ConnectorResult> {
    const base = allowedServiceUrl(address.serviceUrl);
    if (!base) return { ok: false, kind: 'permanent', code: 'DELIVERY_FAILED' };
    const root = this.config.upstreamOrigin
      ? `${this.config.upstreamOrigin}/botframework`
      : `${base.origin}${base.pathname.replace(/\/+$/u, '')}`;
    const path = `/v3/conversations/${encodeURIComponent(address.conversationId)}/activities`;
    try {
      const key = await this.accessKey();
      if (!key) return { ok: false, kind: 'retryable' };
      const res = await this.request(
        `${root}${path}${activityId ? `/${encodeURIComponent(activityId)}` : ''}`,
        {
          method,
          headers: {
            authorization: `Bearer ${key}`,
            ...(body ? { 'content-type': 'application/json' } : {}),
          },
          body: body ? JSON.stringify(body) : undefined,
        },
      );
      if (res.ok) {
        const parsed = sentSchema.safeParse(await res.json().catch(() => null));
        return { ok: true, id: (parsed.success && parsed.data.id) || null };
      }
      if (res.status === 429) {
        const seconds = Number(res.headers.get('retry-after'));
        return {
          ok: false,
          kind: 'rate_limited',
          retryAfterMs: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 2000,
        };
      }
      if (res.status === 401) this.key = null; // a key that ended early: the next try takes a new one
      if (res.status === 401 || res.status === 412 || res.status >= 500)
        return { ok: false, kind: 'retryable' };
      const blocked = res.status === 403 || res.status === 404;
      return { ok: false, kind: 'permanent', code: blocked ? 'CHANNEL_BLOCKED' : 'DELIVERY_FAILED' };
    } catch {
      return { ok: false, kind: 'retryable' };
    }
  }
}
