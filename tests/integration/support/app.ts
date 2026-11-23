import { randomInt } from 'node:crypto';

import type { PGlite } from '@electric-sql/pglite';

import { buildContainer, setContainerForTests, type Container } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import type { Db } from '@/lib/db/types';
import type { LiveEvent, LivePublisher } from '@/modules/chat';
import { parseServerEnv } from '@/lib/env';
import { createOwner } from '@/modules/auth';

import { FakeAuthProvider } from '../../support/fake-auth-provider';
import { FakeModels } from '../../support/fake-models';
import { FakeSearch } from '../../support/fake-search';
import { MemoryObjectStore } from '../../support/memory-object-store';
import { createFakeFetch, type UpstreamCall } from '../../support/fake-upstream';
import { MutableClock } from '../../support/mutable-clock';
import { totp } from '../../support/totp';
import { createMigratedDb } from './db';
import { pgliteDb } from './pglite-db';

export const APP_ORIGIN = 'https://msq.test';
export const OWNER_EMAIL = 'owner@example.test';
export const OWNER_PASSWORD = 'correct horse battery staple';

export interface TestApp {
  pg: PGlite;
  db: Db;
  clock: MutableClock;
  provider: FakeAuthProvider;
  container: Container;
  owner: { accountId: string; userId: string };
  upstreamCalls: UpstreamCall[];
  /** Fake AI models used by the ModelGateway (no network). */
  models: FakeModels;
  /** Live events published by the turn runner. */
  live: { threadId: string; event: LiveEvent; payload: Record<string, unknown> }[];
  /** In-memory object storage (R2 port). */
  store: MemoryObjectStore;
  /** Fake search services (Tavily first, Brave fallback); lookup limit 300 ms instead of 20 s. */
  search: { tavily: FakeSearch; brave: FakeSearch };
  /** Back-off waits requested by the gateway (the clock moves forward by each). */
  sleeps: number[];
  /** Waits until every scheduled turn runner has finished. */
  settle(): Promise<void>;
  close(): Promise<void>;
}

/**
 * The real container (services, repositories, SQL) on PGlite with fakes only at the edges:
 * identity provider, AI provider HTTP and the clock. No network.
 */
export async function createTestApp(envOverrides: Record<string, string> = {}): Promise<TestApp> {
  const pg = await createMigratedDb();
  const db = pgliteDb(pg);
  const clock = new MutableClock('2026-11-21T09:00:00Z');
  const provider = new FakeAuthProvider(clock);
  const upstreamCalls: UpstreamCall[] = [];
  const models = new FakeModels();
  const live: TestApp['live'] = [];
  const sleeps: number[] = [];
  const pending = new Set<Promise<void>>();
  const store = new MemoryObjectStore();
  const search = { tavily: new FakeSearch('tavily'), brave: new FakeSearch('brave') };
  const publisher: LivePublisher = {
    async publish(threadId, event, payload) {
      live.push({ threadId, event, payload });
    },
  };
  const env = parseServerEnv({
    NEXT_PUBLIC_APP_URL: APP_ORIGIN,
    IP_HASH_SALT: 'integration-test-salt',
    LOG_LEVEL: 'silent',
    ...envOverrides,
  });
  const container = buildContainer({
    env,
    db,
    clock,
    keyring: createKeyring(Buffer.alloc(32, 7).toString('base64'), 1),
    authProvider: provider,
    fetch: createFakeFetch(upstreamCalls),
    modelFactory: models.factory,
    live: publisher,
    sleep: async (ms) => {
      sleeps.push(ms);
      clock.advance(ms);
    },
    schedule: (task) => {
      const p = task().finally(() => pending.delete(p));
      pending.add(p);
    },
    engineOptions: { flushMs: 0, stopPollMs: 20 },
    objectStore: store,
    searchProviders: [search.tavily, search.brave],
    webTimeoutMs: 300,
  });
  setContainerForTests(container);
  // Supabase Auth creates the auth.users row itself; the fake does it through the shim table.
  const admin = {
    async createUser(email: string, password: string) {
      const created = await provider.createUser(email, password);
      await db.query(`insert into auth.users (id, email) values ($1, $2)`, [created.userId, email]);
      return created;
    },
  };
  const owner = await createOwner(db, admin, {
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    accountName: 'Owner',
    uiLanguage: 'en',
  });
  return {
    pg,
    db,
    clock,
    provider,
    container,
    owner,
    upstreamCalls,
    models,
    live,
    store,
    search,
    sleeps,
    async settle() {
      while (pending.size > 0) await Promise.all([...pending]);
    },
    async close() {
      setContainerForTests(undefined);
      await pg.close();
    },
  };
}

export interface RequestOptions {
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
  /** Send the CSRF header and same-origin Origin (default true). */
  csrf?: boolean;
  ip?: string;
}

export function apiRequest(method: string, path: string, options: RequestOptions = {}): Request {
  const headers: Record<string, string> = {
    'x-forwarded-for': options.ip ?? `198.51.100.${randomInt(1, 254)}`,
    'accept-language': 'en',
    ...options.headers,
  };
  if (options.csrf !== false) {
    headers.origin = APP_ORIGIN;
    headers['x-requested-with'] = 'msq';
  }
  if (options.cookie) headers.cookie = options.cookie;
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  return new Request(`${APP_ORIGIN}/api/v1${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

type Handler = (request: Request, route: never) => Promise<Response>;

/** Calls a route handler like Next.js does, with optional dynamic params. */
export function call(
  handler: Handler,
  request: Request,
  params: Record<string, string> = {},
): Promise<Response> {
  return (handler as (r: Request, c: { params: Promise<Record<string, string>> }) => Promise<Response>)(
    request,
    {
      params: Promise.resolve(params),
    },
  );
}

export function cookieFrom(response: Response): string {
  const setCookie = response.headers.get('set-cookie') ?? '';
  const pair = setCookie.split(';')[0] ?? '';
  if (!pair.startsWith('msq_session=') || pair === 'msq_session=') throw new Error('no session cookie');
  return pair;
}

/** Full sign-in with password + TOTP for an owner who already enrolled. Returns the session cookie. */
export async function signInOwner(app: TestApp): Promise<string> {
  const { POST: signIn } = await import('@/app/api/v1/auth/sign-in/route');
  const { POST: verify } = await import('@/app/api/v1/auth/mfa/verify/route');
  if (!app.provider.users.get(app.owner.userId)!.factors.some((f) => f.status === 'verified')) {
    app.provider.addVerifiedFactor(app.owner.userId);
  }
  const first = await call(
    signIn,
    apiRequest('POST', '/auth/sign-in', {
      body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
      csrf: false,
    }),
  );
  if (first.status !== 200) throw new Error(`sign-in failed ${first.status}`);
  const { challengeToken } = (await first.json()) as { challengeToken: string };
  const code = totp(app.provider.secretOf(app.owner.userId), app.clock.now());
  const second = await call(
    verify,
    apiRequest('POST', '/auth/mfa/verify', { body: { challengeToken, code }, csrf: false }),
  );
  if (second.status !== 200) throw new Error(`verify failed ${second.status}`);
  return cookieFrom(second);
}

/** API-007 → reauth token for sensitive actions. */
export async function reauth(app: TestApp, cookie: string): Promise<string> {
  const { POST } = await import('@/app/api/v1/auth/reauthenticate/route');
  const code = totp(app.provider.secretOf(app.owner.userId), app.clock.now());
  const res = await call(
    POST,
    apiRequest('POST', '/auth/reauthenticate', { cookie, body: { password: OWNER_PASSWORD, code } }),
  );
  if (res.status !== 200) throw new Error(`reauth failed ${res.status}`);
  return ((await res.json()) as { reauthToken: string }).reauthToken;
}
