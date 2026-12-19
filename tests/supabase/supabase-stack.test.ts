import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { verifySignedRequest } from '@/lib/crypto/request-signature';
import { subscribeLive, type LiveEventName, type LiveStatus } from '@/lib/realtime-client';
import { SupabaseAuthProvider } from '@/modules/auth';
import { SupabaseBroadcastPublisher, signRealtimeToken } from '@/modules/chat';

import { totp } from '../support/totp';
import { seedOwnerAccount, withTestUser } from './support/c1';

/**
 * DEV-15 / TD-011 / OQ-7: the parts PGlite cannot run, against the Supabase CLI local stack with this
 * repository's migrations applied by `supabase start`. Values come from `supabase status -o env` (local
 * demo values printed by the CLI, not secrets).
 */
function need(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set (run supabase status -o env)`);
  return value;
}

const env = {
  apiUrl: need('SUPABASE_API_URL'),
  dbUrl: need('SUPABASE_DB_URL'),
  publishableKey: need('SUPABASE_PUBLISHABLE_KEY'),
  secretKey: need('SUPABASE_SECRET_KEY'),
  jwtSecret: need('SUPABASE_JWT_SECRET'),
};

const sql = postgres(withTestUser(env.dbUrl), { max: 2, onnotice: () => undefined });
const account = randomUUID();
const user = randomUUID();
const thread = randomUUID();
const otherThread = randomUUID();

beforeAll(async () => {
  const otherAccount = randomUUID();
  const otherUser = randomUUID();
  for (const [id, acc, email] of [
    [user, account, `rt-${user}@example.test`],
    [otherUser, otherAccount, `rt-${otherUser}@example.test`],
  ] as const) {
    await sql`insert into auth.users (id, email, aud, role) values (${id}, ${email}, 'authenticated', 'authenticated')`;
    await seedOwnerAccount(sql, { accountId: acc, userId: id, email, name: 'Supabase CI' });
  }
  // CR-020 C1: a thread topic is open only to the thread's owner (ADR-022 §6).
  await sql`insert into public.thread (id, account_id, owner_user_id) values (${thread}, ${account}, ${user})`;
  await sql`insert into public.thread (id, account_id, owner_user_id) values (${otherThread}, ${otherAccount}, ${otherUser})`;
});

afterAll(async () => {
  await sql`delete from vault.secrets where name in ('msq_app_url', 'msq_job_hmac_secret')`;
  await sql.end();
});

describe('ADR-007 pg_cron tick (API-108) on Supabase', () => {
  it('the migration schedules msq-jobs-tick every 15 seconds', async () => {
    const jobs = await sql<{ schedule: string; command: string }[]>`
      select schedule, command from cron.job where jobname = 'msq-jobs-tick'`;
    expect(jobs).toEqual([{ schedule: '15 seconds', command: 'select ops.jobs_tick()' }]);
  });

  it('pg_cron + pg_net post a tick signed with the Vault secret, verified by the app code', async () => {
    const received: { headers: IncomingMessage['headers']; body: string; url: string }[] = [];
    const server = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk: Buffer) => (body += chunk.toString('utf8')));
      req.on('end', () => {
        received.push({ headers: req.headers, body, url: req.url ?? '' });
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"claimed":0}');
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '0.0.0.0', resolve));
    const port = (server.address() as AddressInfo).port;
    // The database container reaches the host through the address it sees this connection come from.
    const [client] = await sql<{ host: string }[]>`select host(inet_client_addr()) as host`;
    const host = client!.host;
    const secret = `ci-only-${randomUUID()}`;
    await sql`delete from vault.secrets where name in ('msq_app_url', 'msq_job_hmac_secret')`;
    await sql`select vault.create_secret(${`http://${host}:${port}`}, 'msq_app_url')`;
    await sql`select vault.create_secret(${secret}, 'msq_job_hmac_secret')`;
    try {
      const deadline = Date.now() + 45_000; // at least two 15 s periods
      while (received.length === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 500));
      expect(received.length).toBeGreaterThan(0);
      const tick = received[0]!;
      expect(tick.url).toBe('/api/v1/internal/jobs/tick');
      expect(tick.body).toBe('{}');
      expect(
        verifySignedRequest(secret, {
          timestamp: String(tick.headers['x-msq-timestamp']),
          signature: String(tick.headers['x-msq-signature']),
          body: tick.body,
          now: new Date(),
        }),
      ).toBe(true);
    } finally {
      await sql`delete from vault.secrets where name in ('msq_app_url', 'msq_job_hmac_secret')`;
      server.close();
    }
  });
});

describe('ADR-017 / OQ-7 Realtime with the API-044 token (role msq_realtime)', () => {
  const token = () =>
    signRealtimeToken(env.jwtSecret, { userId: user, topics: [`thread:${thread}`], now: new Date() }).token;

  async function listen(topic: string): Promise<{
    status: Promise<LiveStatus>;
    events: [LiveEventName, Record<string, unknown>][];
    close(): Promise<void>;
  }> {
    const events: [LiveEventName, Record<string, unknown>][] = [];
    let settle: (s: LiveStatus) => void = () => undefined;
    const status = new Promise<LiveStatus>((resolve) => (settle = resolve));
    const sub = await subscribeLive({
      url: env.apiUrl,
      apikey: env.publishableKey,
      topic,
      token: async () => token(),
      onEvent: (event, payload) => events.push([event, payload]),
      onStatus: (s) => {
        if (s !== 'connecting') settle(s);
      },
    });
    return { status, events, close: () => sub.close() };
  }

  it('the browser client subscribes to its own thread and receives live reply events', async () => {
    const live = await listen(`thread:${thread}`);
    try {
      expect(await live.status).toBe('live');
      const publisher = new SupabaseBroadcastPublisher({ url: env.apiUrl, secretKey: env.secretKey, fetch });
      await publisher.publish(thread, 'message.delta', { messageId: 'm1', agentId: 'a1', text: 'Hello' });
      const deadline = Date.now() + 10_000;
      while (live.events.length === 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 200));
      expect(live.events).toEqual([['message.delta', { messageId: 'm1', agentId: 'a1', text: 'Hello' }]]);
    } finally {
      await live.close();
    }
  });

  it('another account’s thread and unknown topics are refused', async () => {
    for (const topic of [`thread:${otherThread}`, 'thread:not-a-thread', 'admin']) {
      const live = await listen(topic);
      try {
        expect(await live.status).toBe('failed');
      } finally {
        await live.close();
      }
    }
  });

  it('the token role has no table privileges and the Data API exposes no table', async () => {
    const [grants] = await sql<{ thread: boolean; message: boolean }[]>`
      select has_table_privilege('msq_realtime', 'public.thread', 'select') as thread,
             has_table_privilege('msq_realtime', 'public.message', 'select,insert') as message`;
    expect(grants).toEqual({ thread: false, message: false });
    const res = await fetch(`${env.apiUrl}/rest/v1/thread?select=id`, {
      headers: { apikey: env.publishableKey, authorization: `Bearer ${token()}` },
    });
    expect(res.status).not.toBe(200);
  });
});

describe('ADR-004 Supabase Auth TOTP (TD-011)', () => {
  it('US-001 password, TOTP enrolment and verification against GoTrue; admin-created e-mail is verified', async () => {
    const provider = new SupabaseAuthProvider({ url: env.apiUrl, secretKey: env.secretKey });
    const email = `owner-${randomUUID()}@example.test`;
    const password = `ci-only-${randomUUID()}`;
    const { userId } = await provider.createUser(email, password);
    // RULE-046: created with email_confirm, so the address counts as verified.
    const [row] = await sql<{ confirmed: boolean }[]>`
      select email_confirmed_at is not null as confirmed from auth.users where id = ${userId}`;
    expect(row?.confirmed).toBe(true);

    expect(await provider.signInWithPassword(email, 'wrong password')).toEqual({ ok: false });
    const first = await provider.signInWithPassword(email, password);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.factors).toEqual([]);
    const { factorId, otpauthUri } = await provider.enrollTotp(first.accessToken);
    const secret = new URL(otpauthUri).searchParams.get('secret')!;
    expect(await provider.verifyTotp(first.accessToken, factorId, '000000')).toBe(false);
    expect(await provider.verifyTotp(first.accessToken, factorId, totp(secret, new Date()))).toBe(true);
    const again = await provider.signInWithPassword(email, password);
    expect(again.ok && again.factors).toEqual([{ id: factorId, type: 'totp', status: 'verified' }]);
    if (again.ok) await provider.signOut(again.accessToken);
  });
});
