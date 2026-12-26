import { createHash } from 'node:crypto';
import net from 'node:net';

import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSqlClient, postgresDb } from '@/lib/db/client';
import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { AuthService } from '@/modules/auth';

import { startWireProxy, type WireProxy } from '../support/pg-wire-proxy';

/**
 * DEF-017 (phase 08 staging hang): pages that need the owner session hung on Vercel until the function was
 * killed. postgres.js pipelined the session lookup behind other queries on a pooled connection, and Supavisor
 * transaction mode never answered. These tests run the real postgres.js client with the production settings
 * through a wire-protocol proxy that counts pipelined queries and can stall like a frozen pooler.
 *
 * The database is PGlite over TCP (one connection, as in the e2e run), or a real Postgres when
 * MSQ_TEST_POSTGRES_URL is set, which also runs the production pool size (3).
 */
const REAL_PG = process.env.MSQ_TEST_POSTGRES_URL;
const POOL_MAX = REAL_PG ? 3 : 1;

const SCHEMA = `
  create schema if not exists ops;
  create schema if not exists app;
  create schema if not exists identity;
  -- CR-020 C1: the session lookup asks for the login's role in the session's account (stub: always owner).
  create or replace function app.open_account_role(p_user uuid, p_account uuid) returns text
    language sql stable as $fn$ select 'owner'::text $fn$;
  -- CR-020 C7: and for the last day of an account or a login that is being deleted (stub: never).
  create or replace function app.open_account_state(p_user uuid, p_account uuid)
    returns table (state text, delete_after timestamptz)
    language sql stable as $fn$ select 'active'::text, null::timestamptz $fn$;
  drop table if exists ops.user_session;
  drop table if exists identity.login;
  drop table if exists public.app_user;
  create table public.app_user (
    id uuid primary key default gen_random_uuid(),
    account_id uuid not null default gen_random_uuid(),
    email text not null,
    role text not null default 'owner',
    -- CR-016: the session lookup (findLiveSession) reads the second-factor setting too.
    second_factor_enabled boolean not null default true
  );
  -- CR-020 C3: a deactivated login has no live session (RULE-123).
  create table identity.login (user_id uuid primary key, state text not null default 'active', delete_after timestamptz);
  create table ops.user_session (
    id uuid primary key default gen_random_uuid(),
    account_id uuid not null,
    user_id uuid not null references public.app_user (id),
    token_hash text not null unique,
    ip_hash text,
    user_agent text,
    last_activity_at timestamptz not null,
    created_at timestamptz not null,
    revoked_at timestamptz,
    -- CR-017 B3: the session lookup also reads the forced password change flag.
    password_change_required boolean not null default false
  );
`;

let pglite: PGlite | undefined;
let socketServer: PGLiteSocketServer | undefined;
let target: { host: string; port: number; database: string };
const clock = { now: () => new Date() };
const tokens: string[] = [];

async function freePort(): Promise<number> {
  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as net.AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

const sha256Hex = (value: string) => createHash('sha256').update(value).digest('hex');

beforeAll(async () => {
  if (REAL_PG) {
    const url = new URL(REAL_PG);
    target = { host: url.hostname, port: Number(url.port || 5432), database: url.pathname.slice(1) };
    const admin = postgres(REAL_PG, { max: 1, onnotice: () => undefined });
    await admin.unsafe(SCHEMA).simple();
    await admin.end();
  } else {
    pglite = await PGlite.create();
    await pglite.exec(SCHEMA);
    const port = await freePort();
    socketServer = new PGLiteSocketServer({ db: pglite, port, host: '127.0.0.1', maxConnections: 8 });
    await socketServer.start();
    target = { host: '127.0.0.1', port, database: 'postgres' };
  }
  // One owner with a few live sessions (several browser tabs).
  const sql = postgres(`postgres://postgres:postgres@${target.host}:${target.port}/${target.database}`, {
    max: 1,
    max_pipeline: 1,
  });
  const [user] = await sql<{ id: string; account_id: string }[]>`
    insert into public.app_user (email) values ('owner@example.test') returning id, account_id`;
  await sql`insert into identity.login (user_id) values (${user!.id})`;
  for (let i = 0; i < 4; i += 1) {
    const token = `session-token-${i}`;
    tokens.push(token);
    await sql`insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
              values (${user!.account_id}, ${user!.id}, ${sha256Hex(token)}, now(), now())`;
  }
  await sql.end();
}, 60_000);

afterAll(async () => {
  await socketServer?.stop();
  await pglite?.close();
});

function authService(db: Db): AuthService {
  return new AuthService({
    db,
    clock,
    idleMinutes: 60,
    hashSalt: 'test-salt',
    provider: {} as never,
    keyring: {} as never,
  });
}

/** One page render: the layout and the page each look up the session, then the page loads its data. */
async function renderPage(db: Db, token: string): Promise<string[]> {
  const auth = authService(db);
  const [layoutUser, pageUser] = await Promise.all([auth.authenticate(token), auth.authenticate(token)]);
  const rows = await Promise.all([
    db.query<{ n: number }>('select count(*)::int as n from ops.user_session where account_id = $1', [
      pageUser.accountId,
    ]),
    db.query<{ email: string }>('select email from public.app_user where id = $1', [layoutUser.userId]),
    db.transaction((tx) =>
      tx.query<{ id: string }>('select id from ops.user_session where token_hash = $1 for update', [
        sha256Hex(token),
      ]),
    ),
  ]);
  return [layoutUser.email, String(rows[0][0]?.n), rows[1][0]?.email ?? ''];
}

describe('DEF-017 database client through a transaction-mode pooler', () => {
  let proxy: WireProxy;

  beforeAll(async () => {
    proxy = await startWireProxy(target, target.database);
  });
  afterAll(async () => {
    await proxy.close();
  });

  it('DEF-017 the proxy sees pipelining with the postgres.js defaults (control)', async () => {
    const control = await startWireProxy(target, target.database);
    const sql = postgres(control.url, { prepare: false, max: 1 });
    await Promise.all(Array.from({ length: 6 }, (_, i) => sql.unsafe('select $1::int as n', [i])));
    await sql.end();
    await control.close();
    expect(control.pipelined).toBeGreaterThan(0);
  });

  it('DEF-017 concurrent authenticated page renders never pipeline and all finish (production settings)', async () => {
    const sql = createSqlClient(proxy.url, POOL_MAX);
    const db = postgresDb(sql);
    try {
      const started = performance.now();
      // Several navigations at once in one Fluid instance, each with layout + page in parallel.
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, i) => renderPage(db, tokens[i % tokens.length]!)),
      );
      expect(results.every(([email, count]) => email === 'owner@example.test' && count === '4')).toBe(true);
      expect(proxy.pipelined).toBe(0);
      expect(proxy.maxInFlight).toBe(1);
      expect(proxy.connections).toBeLessThanOrEqual(POOL_MAX);
      expect(performance.now() - started).toBeLessThan(10_000);
    } finally {
      await sql.end({ timeout: 1 });
    }
  });

  it('DEF-017 the session lookup is a single query, never inside a transaction', async () => {
    const sql = createSqlClient(proxy.url, POOL_MAX);
    const inner = postgresDb(sql);
    const seen: string[] = [];
    const recording: Db = {
      query: (text, params) => {
        seen.push(text.trim().split(/\s+/)[0]!.toLowerCase());
        return inner.query(text, params);
      },
      transaction: (fn) => {
        seen.push('transaction');
        return inner.transaction(fn);
      },
    };
    try {
      const user = await authService(recording).authenticate(tokens[0]);
      expect(user.email).toBe('owner@example.test');
      expect(seen).not.toContain('transaction');
      expect(seen[0]).toBe('select');
    } finally {
      await sql.end({ timeout: 1 });
    }
  });

  it('DEF-017 a pooler that stops answering gives SERVICE_UNAVAILABLE in seconds, not a hang', async () => {
    const stalled = await startWireProxy(target, target.database);
    const sql = createSqlClient(stalled.url, 1, { querySeconds: 1, connectSeconds: 2 });
    const db = postgresDb(sql);
    try {
      await db.query('select 1'); // connected and working
      stalled.stall();
      const started = performance.now();
      const error = await authService(db)
        .authenticate(tokens[0])
        .then(() => null)
        .catch((e: unknown) => e);
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe('SERVICE_UNAVAILABLE');
      // query_timeout (1 s) + cancel_timeout (2 s) at most.
      expect(performance.now() - started).toBeLessThan(5_000);
      // The pool recovers on a new connection once the pooler answers again.
      stalled.stall(false);
      expect(await db.query<{ ok: number }>('select 1 as ok')).toEqual([{ ok: 1 }]);
    } finally {
      await sql.end({ timeout: 0 });
      await stalled.close();
    }
  });

  it('DEF-017 a queue that never frees a connection gives SERVICE_UNAVAILABLE, not a hang', async () => {
    const sql = createSqlClient(proxy.url, 1, { queueSeconds: 1 });
    const db = postgresDb(sql);
    try {
      let release!: () => void;
      const held = new Promise<void>((resolve) => (release = resolve));
      // A transaction that holds the only connection while the code waits on something else.
      const holder = db.transaction(async (tx) => {
        await tx.query('select 1');
        await held;
      });
      const started = performance.now();
      const error = await db
        .query('select 1')
        .then(() => null)
        .catch((e: unknown) => e);
      expect((error as AppError).code).toBe('SERVICE_UNAVAILABLE');
      expect(performance.now() - started).toBeLessThan(4_000);
      release();
      await holder;
    } finally {
      await sql.end({ timeout: 1 });
    }
  });

  it('DEF-017 every transaction runs with a server-side statement time limit', async () => {
    const sql = createSqlClient(proxy.url, 1);
    const db = postgresDb(sql, { statementMs: 1234, idleInTransactionMs: 5678 });
    try {
      const [row] = await db.transaction((tx) =>
        tx.query<{ st: string; it: string }>(
          `select current_setting('statement_timeout') as st,
                  current_setting('idle_in_transaction_session_timeout') as it`,
        ),
      );
      expect(row).toEqual({ st: '1234ms', it: '5678ms' });
    } finally {
      await sql.end({ timeout: 1 });
    }
  });
});
