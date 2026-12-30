import { createPrivateKey, generateKeyPairSync } from 'node:crypto';

import { SignJWT } from 'jose';

/**
 * Test double of Microsoft's bot service (CR-036, ADR-050; no network, no Microsoft account): its published keys, the key for
 * our own app, and post, change and delete of a message. It also signs calls to our webhook as Microsoft does.
 */
export const TEAMS_APP = {
  TEAMS_APP_ID: '11111111-2222-4333-8444-555555555555',
  TEAMS_APP_SECRET: 'teams-secret-test-only',
  TEAMS_TENANT_ID: '99999999-2222-4333-8444-555555555555',
};
export const SERVICE_URL = 'https://smba.trafficmanager.net/emea/';
const KEY_ID = 'bot-key-1';

function keyPair() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return {
    jwk: { ...publicKey.export({ format: 'jwk' }), kid: KEY_ID, use: 'sig', alg: 'RS256' },
    pem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
  };
}

export interface BotServiceCall {
  method: string;
  url: string;
  conversationId: string;
  activityId: string | null;
  authorization: string | null;
  body: {
    text?: string;
    entities?: { additionalType?: string[] }[];
    attachments?: {
      content: { rtl: boolean; body: { actions: { title: string; data: { msq: string } }[] }[] };
    }[];
  };
}
export interface TokenOptions {
  now: Date;
  audience?: string;
  issuer?: string;
  serviceUrl?: string | null;
  /** Signs with a key that Microsoft does not publish. */
  foreignKey?: boolean;
  expiresIn?: number;
}

export class FakeBotService {
  readonly calls: BotServiceCall[] = [];
  tokenRequests = 0;
  endorsements: string[] = ['msteams'];
  keysDown = false;
  private readonly keys = keyPair();
  private foreign: ReturnType<typeof keyPair> | null = null;
  private script: { status: number; retryAfter?: number }[] = [];
  private nextId = 500;

  /** The next calls to a conversation answer with these statuses. */
  fail(...statuses: (number | { status: number; retryAfter: number })[]): void {
    this.script.push(...statuses.map((s) => (typeof s === 'number' ? { status: s } : s)));
  }

  reset(): void {
    this.calls.length = 0;
    this.tokenRequests = 0;
    this.script = [];
    this.endorsements = ['msteams'];
    this.keysDown = false;
  }

  /** New messages with a text, in order. */
  get texts(): string[] {
    return this.calls.filter((c) => c.method === 'POST' && c.body.text).map((c) => c.body.text!);
  }

  /** The buttons of the last message that has some. */
  get buttons(): { title: string; data: { msq: string } }[] {
    const last = this.calls.findLast((c) => c.body.attachments);
    return last?.body.attachments![0]!.content.body.flatMap((row) => row.actions) ?? [];
  }

  async token(options: TokenOptions): Promise<string> {
    const { now, serviceUrl = SERVICE_URL, expiresIn = 3600 } = options;
    if (options.foreignKey) this.foreign ??= keyPair();
    const { pem } = options.foreignKey ? this.foreign! : this.keys;
    const seconds = Math.floor(now.getTime() / 1000);
    return new SignJWT(serviceUrl === null ? {} : { serviceurl: serviceUrl })
      .setProtectedHeader({ alg: 'RS256', kid: KEY_ID })
      .setIssuer(options.issuer ?? 'https://api.botframework.com')
      .setAudience(options.audience ?? TEAMS_APP.TEAMS_APP_ID)
      .setIssuedAt(seconds)
      .setExpirationTime(seconds + expiresIn)
      .sign(createPrivateKey(pem));
  }

  /** Null when the request is for another service. */
  handle(url: string, method: string, headers: Headers, body: string | null): Response | null {
    const { pathname } = new URL(url);
    if (pathname.endsWith('/v1/.well-known/keys') || pathname === '/botframework/keys')
      return this.keysDown
        ? new Response('unavailable', { status: 503 })
        : Response.json({ keys: [{ ...this.keys.jwk, endorsements: this.endorsements }] });
    if (pathname.endsWith('/oauth2/v2.0/token')) {
      this.tokenRequests++;
      const form = new URLSearchParams(body ?? '');
      return form.get('client_secret') === TEAMS_APP.TEAMS_APP_SECRET &&
        form.get('scope') === 'https://api.botframework.com/.default'
        ? Response.json({
            token_type: 'Bearer',
            expires_in: 3600,
            access_token: `app-key-${this.tokenRequests}`,
          })
        : Response.json({ error: 'invalid_client' }, { status: 401 });
    }
    const target = /\/v3\/conversations\/([^/]+)\/activities(?:\/([^/]+))?$/u.exec(pathname);
    if (!target) return null;
    const scripted = this.script.shift();
    if (scripted)
      return Response.json(
        { error: { code: 'Scripted' } },
        {
          status: scripted.status,
          headers: scripted.retryAfter ? { 'retry-after': String(scripted.retryAfter) } : {},
        },
      );
    this.calls.push({
      method,
      url,
      conversationId: decodeURIComponent(target[1]!),
      activityId: target[2] ? decodeURIComponent(target[2]) : null,
      authorization: headers.get('authorization'),
      body: JSON.parse(body ?? '{}') as BotServiceCall['body'],
    });
    if (method === 'DELETE') return new Response(null, { status: 200 });
    return Response.json({ id: target[2] ? decodeURIComponent(target[2]) : `m${++this.nextId}` });
  }

  fetch(): typeof fetch {
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : input.toString();
      const body = init?.body ? await new Response(init.body).text() : null;
      return (
        this.handle(url, init?.method ?? 'GET', new Headers(init?.headers), body) ??
        new Response('not found', { status: 404 })
      );
    }) as typeof fetch;
  }
}

/** An activity as Teams sends it. */
export function teamsActivity(
  values: Record<string, unknown> & { at: Date; person?: string; tenant?: string; chat?: string },
): Record<string, unknown> {
  const { at, person = 'moaaz', tenant = 'company-1', chat = `a:chat-${tenant}-${person}`, ...rest } = values;
  return {
    type: 'message',
    timestamp: at.toISOString(),
    serviceUrl: SERVICE_URL,
    channelId: 'msteams',
    from: { id: `29:${person}`, name: 'Test Person' },
    recipient: { id: `28:${TEAMS_APP.TEAMS_APP_ID}`, name: 'MoaazTech Squad' },
    conversation: { id: chat, conversationType: 'personal', tenantId: tenant },
    locale: 'en-US',
    ...rest,
  };
}
