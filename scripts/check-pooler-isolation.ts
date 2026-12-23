/**
 * W-C1b (ADR-022 follow-up, SEC-071): proves on a real transaction-mode pooler that the account context of one
 * transaction is never visible to another one.
 *
 *   ISOLATION_DATABASE_URL=…  ISOLATION_ACCOUNT=<user id>:<account id>  npx tsx scripts/check-pooler-isolation.ts
 *
 * Read-only: every transaction is `read only` and nothing is written. Prints counts and PASS/FAIL only, never the
 * connection string, an id or a row. Run by hand from Actions -> Staging smoke (see staging-smoke-howto.md).
 */
import { randomUUID } from 'node:crypto';

import type { Sql } from 'postgres';

import { createSqlClient } from '../src/lib/db/client';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROUNDS = 25;
const PARALLEL = 6;

interface Context {
  userId: string;
  accountId: string;
}
interface Seen {
  pid: number;
  role: string;
  userId: string | null;
  accountId: string | null;
  /** The account the database accepts for this context (null = no membership). */
  account: string | null;
  threads: number;
  foreign: number;
}

/** What the current transaction sees: its settings, and the rows Row Level Security lets through. */
async function look(tx: Pick<Sql, 'unsafe'>): Promise<Seen> {
  const [row] = await tx.unsafe<Seen[]>(
    `select pg_backend_pid() as pid, current_user::text as role,
            nullif(current_setting('app.user_id', true), '') as "userId",
            nullif(current_setting('app.account_id', true), '') as "accountId",
            app.current_account()::text as account,
            (select count(*)::int from public.thread) as threads,
            (select count(*)::int from public.thread
              where account_id::text is distinct from nullif(current_setting('app.account_id', true), '')) as foreign`,
  );
  if (!row) throw new Error('No answer from the database.');
  return row;
}

async function enter(tx: Pick<Sql, 'unsafe'>, ctx: Context): Promise<void> {
  await tx.unsafe(
    `select set_config('app.user_id', $1, true), set_config('app.account_id', $2, true),
            set_config('app.actor', 'member', true)`,
    [ctx.userId, ctx.accountId],
  );
}

/** Two parties wait for each other here, so both transactions are certainly open at the same time. */
function barrier(parties: number): () => Promise<void> {
  let waiting = 0;
  let open: () => void = () => undefined;
  const all = new Promise<void>((resolve) => (open = resolve));
  return () => {
    waiting += 1;
    if (waiting === parties) open();
    return all;
  };
}

function readInput(): { url: string; real: Context } {
  const raw = process.env.ISOLATION_DATABASE_URL?.trim();
  const [userId = '', accountId = ''] = (process.env.ISOLATION_ACCOUNT ?? '').trim().split(':');
  if (!raw || !URL.canParse(raw)) throw new Error('ISOLATION_DATABASE_URL is missing or not a valid URL.');
  if (!UUID.test(userId) || !UUID.test(accountId)) {
    throw new Error('ISOLATION_ACCOUNT must be <user id>:<account id>.');
  }
  const url = new URL(raw);
  if (!/^msq_app(\.|$)/.test(url.username)) throw new Error('The user must be msq_app.');
  // This check runs over the public internet: never without TLS.
  if (process.env.ISOLATION_LOCAL !== '1') url.searchParams.set('sslmode', 'require');
  return { url: url.toString(), real: { userId, accountId } };
}

async function main(): Promise<void> {
  const { url, real } = readInput();
  const a = createSqlClient(url, 1);
  const b = createSqlClient(url, 1);
  const many = createSqlClient(url, PARALLEL);
  const failures = new Set<string>();
  const check = (ok: boolean, name: string) => void (ok || failures.add(name));

  const matches = (seen: Seen, ctx: Context) => {
    check(seen.role === 'msq_app', 'every transaction runs as msq_app');
    check(
      seen.userId === ctx.userId && seen.accountId === ctx.accountId,
      'a transaction reads only its own context',
    );
    check(seen.foreign === 0, 'no row of another account is visible');
    if (ctx === real) {
      check(seen.account === real.accountId && seen.threads > 0, 'the real account sees its own rows');
    } else {
      check(seen.account === null && seen.threads === 0, 'a stranger sees no row');
    }
  };
  const isEmpty = (seen: Seen) => {
    check(
      seen.userId === null && seen.accountId === null && seen.account === null && seen.threads === 0,
      'without a context nothing is visible',
    );
  };

  /** pid -> the contexts it served: proves that server connections were really shared. */
  const served = new Map<number, Set<string>>();
  const note = (pid: number, who: string) => served.set(pid, (served.get(pid) ?? new Set()).add(who));

  try {
    // 1. Two transactions open at the same time, each read twice around the other's reads.
    for (let i = 0; i < ROUNDS; i += 1) {
      const stranger: Context = { userId: randomUUID(), accountId: randomUUID() };
      const [first, second] = i % 2 === 0 ? [real, stranger] : [stranger, real];
      const bothOpen = barrier(2);
      const bothRead = barrier(2);
      const run = (sql: Sql, ctx: Context) =>
        sql.begin('read only', async (tx) => {
          await enter(tx, ctx);
          await bothOpen();
          const before = await look(tx);
          await bothRead();
          const after = await look(tx);
          matches(before, ctx);
          matches(after, ctx);
          return after.pid;
        });
      const [pidA, pidB] = await Promise.all([run(a, first), run(b, second)]);
      check(pidA !== pidB, 'the two transactions were open at the same time');
      note(pidA, first === real ? 'real' : 'stranger');
      note(pidB, second === real ? 'real' : 'stranger');
      // 2. Straight after the commits, the same clients without a context.
      for (const sql of [a, b]) {
        const seen = await sql.begin('read only', (tx) => look(tx));
        isEmpty(seen);
        note(seen.pid, 'none');
      }
    }

    // 3. A mixed crowd: real, stranger and no context at once on shared server connections.
    for (let i = 0; i < ROUNDS; i += 1) {
      await Promise.all(
        Array.from({ length: PARALLEL }, (_, n) =>
          many.begin('read only', async (tx) => {
            const turn = (n + i) % 3;
            const kind = turn === 0 ? 'real' : turn === 1 ? 'stranger' : 'none';
            const ctx = kind === 'real' ? real : { userId: randomUUID(), accountId: randomUUID() };
            if (kind !== 'none') await enter(tx, ctx);
            const seen = await look(tx);
            if (kind === 'none') isEmpty(seen);
            else matches(seen, ctx);
            note(seen.pid, kind);
          }),
        ),
      );
    }
  } finally {
    await Promise.all([a, b, many].map((sql) => sql.end({ timeout: 5 })));
  }

  const shared = [...served.values()].filter((kinds) => kinds.size > 1).length;
  check(shared > 0, 'at least one server connection served different contexts');
  process.stdout.write(
    `Rounds: ${ROUNDS} interleaved pairs, ${ROUNDS} x ${PARALLEL} mixed. ` +
      `Server connections: ${served.size}, shared by different contexts: ${shared}.\n`,
  );
  for (const name of failures) process.stdout.write(`FAIL ${name}\n`);
  if (failures.size > 0) throw new Error('Isolation check failed.');
  process.stdout.write('PASS no transaction saw another context or its rows.\n');
}

main().catch((error: unknown) => {
  // Driver errors can carry the host or the user name: print the code, or our own message.
  const code = error instanceof Error && 'code' in error ? String(error.code) : undefined;
  process.stderr.write(`${code ? `Database error ${code}` : (error as Error).message}\n`);
  process.exitCode = 1;
});
