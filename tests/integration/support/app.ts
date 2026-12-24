import { randomInt } from 'node:crypto';

import type { PGlite } from '@electric-sql/pglite';

import {
  buildContainer,
  setContainerForTests,
  type Container,
  type ContainerParts,
} from '@/app/_server/container';
import { SESSION_COOKIE } from '@/lib/cookies';
import { createKeyring } from '@/lib/crypto/envelope';
import { setAmbientContextForTests } from '@/lib/db/context';
import type { Db } from '@/lib/db/types';
import type { LiveEvent, LivePublisher } from '@/modules/chat';
import { parseServerEnv } from '@/lib/env';
import { createOwner } from '@/modules/auth';

import { FakeAuthProvider } from '../../support/fake-auth-provider';
import { FakeChannel } from '../../support/fake-channel';
import { FakeCodeMailer } from '../../support/fake-code-mailer';
import { FakeModels } from '../../support/fake-models';
import { FakeSearch } from '../../support/fake-search';
import { MemoryObjectStore } from '../../support/memory-object-store';
import { createFakeFetch, type UpstreamCall } from '../../support/fake-upstream';
import { mirrorAuthUsers } from '../../support/mirror-auth-users';
import { MutableClock } from '../../support/mutable-clock';
import { totp } from '../../support/totp';
import { createMigratedDb } from './db';
import { pgliteDb, pgliteGlobalDb, pgliteStaffDb, pgliteSystemDb, pgliteTenantDb } from './pglite-db';

export const APP_ORIGIN = 'https://msq.test';
export const OWNER_EMAIL = 'owner@example.test';
/**
 * CR-018 RULE-097: a compliant test password (8..20 ASCII characters with the four types), built from parts so no
 * key-shaped literal is committed. A non-compliant one would force a change at every sign-in (RULE-096).
 */
export const OWNER_PASSWORD = ['Correct', '-', 'Horse', '7', 'Bat'].join('');

export interface TestApp {
  pg: PGlite;
  /** Superuser connection for test set-up and assertions (bypasses RLS; the app itself never uses it). */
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
  /** CR-016: `notification.created` events sent on `notifications:<account>`. */
  notificationEvents: { accountId: string; payload: { notificationId: string; type: string } }[];
  /** In-memory object storage (storage port); unused when a test passes its own `objectStore`. */
  store: MemoryObjectStore;
  /** Fake search services (Tavily first, Brave fallback); lookup limit 300 ms instead of 20 s. */
  search: { tavily: FakeSearch; brave: FakeSearch };
  /** Back-off waits requested by the gateway (the clock moves forward by each). */
  sleeps: number[];
  /** Fake e-mail channel (US-040) and a fake Telegram channel (ADR-015 abstraction, RULE-044 fallback). */
  email: FakeChannel;
  telegram: FakeChannel;
  /** CR-017: fake mail adapter for e-mailed codes (the only place a code can be read, RULE-094). */
  codeMailer: FakeCodeMailer;
  /** Waits until every background job started in-process has finished. */
  settle(): Promise<void>;
  /** One scheduler tick (API-108 without HTTP), then waits for the dispatched jobs. */
  tick(): Promise<number>;
  close(): Promise<void>;
}

/**
 * The real container (services, repositories, SQL) on PGlite with fakes only at the edges:
 * identity provider, AI provider HTTP and the clock. No network.
 */
export async function createTestApp(
  envOverrides: Record<string, string> = {},
  parts: Partial<
    Pick<ContainerParts, 'runnerOptions' | 'engineOptions' | 'telegramTransport' | 'objectStore' | 'botCheck'>
  > = {},
): Promise<TestApp> {
  const pg = await createMigratedDb();
  const db = pgliteDb(pg);
  const clock = new MutableClock('2026-11-21T09:00:00Z');
  const provider = new FakeAuthProvider(clock, mirrorAuthUsers(db));
  const upstreamCalls: UpstreamCall[] = [];
  const models = new FakeModels();
  const live: TestApp['live'] = [];
  const notificationEvents: TestApp['notificationEvents'] = [];
  const sleeps: number[] = [];
  const pending = new Set<Promise<void>>();
  const store = new MemoryObjectStore(clock);
  const search = { tavily: new FakeSearch('tavily'), brave: new FakeSearch('brave') };
  const email = new FakeChannel('email');
  const telegram = new FakeChannel('telegram');
  const codeMailer = new FakeCodeMailer();
  const publisher: LivePublisher = {
    async publish(threadId, event, payload) {
      live.push({ threadId, event, payload });
    },
    async publishNotification({ accountId }, payload) {
      notificationEvents.push({ accountId, payload });
    },
  };
  const env = parseServerEnv({
    NEXT_PUBLIC_APP_URL: APP_ORIGIN,
    IP_HASH_SALT: 'integration-test-salt',
    LOG_LEVEL: 'silent',
    ...envOverrides,
  });
  // CR-020 C1: the app runs on the three roles exactly as in production (tenant `msq_app` under RLS with an
  // account context, `msq_system` for named platform steps, `msq_global` for logins).
  const systemDb = pgliteSystemDb(pg);
  const container = buildContainer({
    env,
    db: pgliteTenantDb(pg),
    systemDb,
    globalDb: pgliteGlobalDb(pg),
    staffDb: pgliteStaffDb(pg),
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
    // With a Telegram transport the real Telegram adapter (slice 8) is used instead of the fake channel.
    channelAdapters: parts.telegramTransport ? { email } : { email, telegram },
    inProcessJobs: true,
    codeMailer,
    // CR-018 RULE-099: no real waits between the retries of a password save in tests.
    passwordSave: { callTimeoutMs: 1_000, retryDelaysMs: [0, 0] },
    ...parts,
  });
  setContainerForTests(container);
  // Supabase Auth creates the auth.users row itself; the fake does it through the shim table.
  const admin = {
    async createUser(address: string, password: string) {
      const created = await provider.createUser(address, password);
      // Created with email_confirm (as scripts/create-owner.ts does): the address counts as verified.
      await db.query(`insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())`, [
        created.userId,
        address,
      ]);
      return created;
    },
  };
  const owner = await createOwner(systemDb, admin, {
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    accountName: 'Owner',
    uiLanguage: 'en',
  });
  // EC-233 compares due times with this moment. It comes from the database clock; the test clock may start in the past.
  await db.query(`update public.account set state_changed_at = '2000-01-01' where id = $1`, [
    owner.accountId,
  ]);
  await db.query(`update public.account_subscription set live_since = '2000-01-01' where account_id = $1`, [
    owner.accountId,
  ]);
  // Service calls a test makes directly run as the owner (requests, jobs and webhooks set their own context).
  setAmbientContextForTests({ ...owner, actor: 'member' });
  const previousScreen = screenAccountId;
  screenAccountId = owner.accountId;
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
    notificationEvents,
    store,
    search,
    sleeps,
    email,
    telegram,
    codeMailer,
    async settle() {
      while (pending.size > 0) await Promise.all([...pending]);
    },
    async tick() {
      const { claimed } = await container.jobs.tick();
      while (pending.size > 0) await Promise.all([...pending]);
      return claimed;
    },
    async close() {
      while (pending.size > 0) await Promise.allSettled([...pending]);
      setContainerForTests(undefined);
      setAmbientContextForTests(undefined);
      screenAccountId = previousScreen; // a suite that opened a second app goes back to its own screen
      await pg.close();
    },
  };
}

/** CR-020 C2: the account the test's "screen" shows; sent as `X-Account-Id` with every signed-in request. */
let screenAccountId: string | undefined;

export interface RequestOptions {
  body?: unknown;
  cookie?: string;
  headers?: Record<string, string>;
  /** Send the CSRF header and same-origin Origin (default true). */
  csrf?: boolean;
  ip?: string;
  /** `X-Account-Id` of a signed-in request: the owner's account by default, another one, or none (`null`). */
  account?: string | null;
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
  if (options.cookie) {
    headers.cookie = options.cookie;
    const account = options.account === undefined ? screenAccountId : options.account;
    if (account) headers['x-account-id'] ??= account;
  }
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
  if (!pair.startsWith(`${SESSION_COOKIE}=`) || pair === `${SESSION_COOKIE}=`)
    throw new Error('no session cookie');
  return pair;
}

/** CR-017: the owner's authenticator app is on (a verified factor at the provider and `totp_enabled`). */
export async function ensureAuthenticatorOn(app: TestApp): Promise<void> {
  if (!app.provider.users.get(app.owner.userId)!.factors.some((f) => f.status === 'verified')) {
    app.provider.addVerifiedFactor(app.owner.userId);
  }
  await app.db.query(`update identity.login set totp_enabled = true where user_id = $1`, [app.owner.userId]);
}

/** API-002 with the owner's password: the sign-in challenge (CR-017, never a session). */
export async function passwordStep(app: TestApp, ip?: string): Promise<Record<string, unknown>> {
  const { POST: signIn } = await import('@/app/api/v1/auth/sign-in/route');
  const first = await call(
    signIn,
    apiRequest('POST', '/auth/sign-in', {
      body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
      csrf: false,
      ip,
    }),
  );
  if (first.status !== 200) throw new Error(`sign-in failed ${first.status}`);
  return (await first.json()) as Record<string, unknown>;
}

/**
 * Full sign-in with password + authenticator app code (CR-017 "Use my app"). Turns the app on first, so the shared
 * helpers never touch the e-mail limits (RULE-090). Returns the session cookie.
 */
export async function signInOwner(app: TestApp): Promise<string> {
  const { POST: verify } = await import('@/app/api/v1/auth/mfa/verify/route');
  await ensureAuthenticatorOn(app);
  const { challengeToken } = (await passwordStep(app)) as { challengeToken: string };
  const code = totp(app.provider.secretOf(app.owner.userId), app.clock.now());
  const second = await call(
    verify,
    apiRequest('POST', '/auth/mfa/verify', { body: { challengeToken, method: 'totp', code }, csrf: false }),
  );
  if (second.status !== 200) throw new Error(`verify failed ${second.status}`);
  return cookieFrom(second);
}

/** CR-017 sign-in with the authenticator app off: password, then the e-mailed code. Returns the session cookie. */
export async function signInOwnerByEmail(app: TestApp): Promise<string> {
  const { POST: verify } = await import('@/app/api/v1/auth/mfa/verify/route');
  const challenge = (await passwordStep(app)) as { challengeToken: string; emailCodeSent: boolean };
  if (!challenge.emailCodeSent) throw new Error('sign-in code not e-mailed');
  const second = await call(
    verify,
    apiRequest('POST', '/auth/mfa/verify', {
      body: {
        challengeToken: challenge.challengeToken,
        method: 'email',
        code: app.codeMailer.last('sign_in'),
      },
      csrf: false,
    }),
  );
  if (second.status !== 200) throw new Error(`verify failed ${second.status}`);
  return cookieFrom(second);
}

/** API-007 → reauth token for sensitive actions (password + authenticator app code, CR-017). */
export async function reauth(app: TestApp, cookie: string): Promise<string> {
  const { POST } = await import('@/app/api/v1/auth/reauthenticate/route');
  await ensureAuthenticatorOn(app);
  const code = totp(app.provider.secretOf(app.owner.userId), app.clock.now());
  const res = await call(
    POST,
    apiRequest('POST', '/auth/reauthenticate', {
      cookie,
      body: { password: OWNER_PASSWORD, method: 'totp', code },
    }),
  );
  if (res.status !== 200) throw new Error(`reauth failed ${res.status}`);
  return ((await res.json()) as { reauthToken: string }).reauthToken;
}
