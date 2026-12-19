import { AsyncLocalStorage } from 'node:async_hooks';

import { AppError } from '../errors';
import type { Db, TransactionOptions } from './types';

/**
 * CR-020 C1 (ADR-022 §2): the account context of tenant queries. Every query of the tenant connection runs in a
 * transaction that first sets `app.user_id`, `app.account_id` and `app.actor` with `set_config(…, true)` (local to
 * that transaction, SEC-071), so Row Level Security for `msq_app` shows only that account's rows (and only the
 * member's own private rows). The values come from the server-side session, the job row or the channel link, never
 * from the browser. Without a context the tenant connection refuses to run anything (`TENANT_CONTEXT_MISSING`).
 */
export type AccountActor = 'member' | 'job' | 'channel';

export interface AccountContext {
  userId: string;
  accountId: string;
  actor: AccountActor;
}

interface Scope {
  ctx?: AccountContext;
}

/**
 * The bundler may load this module more than once in one server process (one copy for route handlers, one for
 * page rendering). The scope storage and the page holder must be the same for every copy, or a context set while
 * rendering a page is invisible to the tenant connection; so both live on `globalThis` under one registered key.
 */
interface SharedState {
  storage: AsyncLocalStorage<Scope>;
  fallback?: ContextHolder;
}
const SHARED_KEY = Symbol.for('msq.db.accountContext');
const shared: SharedState =
  ((globalThis as Record<symbol, unknown>)[SHARED_KEY] as SharedState | undefined) ??
  ((globalThis as Record<symbol, unknown>)[SHARED_KEY] = {
    storage: new AsyncLocalStorage<Scope>(),
  } as SharedState);
const storage = shared.storage;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTORS: readonly AccountActor[] = ['member', 'job', 'channel'];

function checked(ctx: AccountContext): AccountContext {
  if (!UUID.test(ctx.userId) || !UUID.test(ctx.accountId) || !ACTORS.includes(ctx.actor)) {
    throw new AppError('TENANT_CONTEXT_MISSING', { detail: 'Invalid account context.' });
  }
  return { userId: ctx.userId, accountId: ctx.accountId, actor: ctx.actor };
}

/** Runs `fn` with this account context for every tenant query it makes (jobs, channels, tests). */
export function withAccountContext<T>(ctx: AccountContext, fn: () => Promise<T>): Promise<T> {
  let valid: AccountContext;
  try {
    valid = checked(ctx);
  } catch (error) {
    return Promise.reject(error);
  }
  return storage.run({ ctx: valid }, fn);
}

/**
 * Opens an empty scope for one request (`withApi`). The session guard fills it with
 * {@link setRequestAccountContext} once the session is known, so everything after the guard runs in the context.
 */
export function runInRequestScope<T>(fn: () => Promise<T>): Promise<T> {
  return storage.run({}, fn);
}

/** The session guard's account context for the rest of the request. Refused outside a request scope. */
export function setRequestAccountContext(ctx: AccountContext): void {
  const scope = storage.getStore();
  if (scope) {
    scope.ctx = checked(ctx);
    return;
  }
  if (shared.fallback) {
    shared.fallback.set(checked(ctx));
    return;
  }
  throw new AppError('TENANT_CONTEXT_MISSING', { detail: 'No request scope.' });
}

/**
 * Server Components have no `withApi` wrapper: the page session helper registers a per-request holder (React
 * `cache`, one object per request) that this module reads when no scope is open.
 */
export interface ContextHolder {
  get(): AccountContext | undefined;
  set(ctx: AccountContext): void;
}
export function registerContextHolder(holder: ContextHolder | undefined): void {
  shared.fallback = holder;
}

let ambientForTests: AccountContext | undefined;
/**
 * Tests only (like `setContainerForTests`): the context of service calls a test makes directly, outside any
 * request, job or webhook. Never consulted inside a scope, so requests and jobs stay strict.
 */
export function setAmbientContextForTests(ctx: AccountContext | undefined): void {
  if (process.env.NODE_ENV === 'production') throw new Error('test-only');
  ambientForTests = ctx ? checked(ctx) : undefined;
}

export function currentAccountContext(): AccountContext | undefined {
  const scope = storage.getStore();
  if (scope) return scope.ctx;
  return shared.fallback?.get() ?? ambientForTests;
}

/** The settings written at the start of each tenant transaction. */
export function contextSettings(ctx: AccountContext): Record<string, string> {
  return { 'app.user_id': ctx.userId, 'app.account_id': ctx.accountId, 'app.actor': ctx.actor };
}

export interface TenantDbOptions {
  /** Tests only: run each tenant transaction as this role (`msq_app`) on a single-login PGlite. */
  role?: string;
}

/**
 * The tenant `Db` (connection `msq_app`): every statement runs inside a transaction that carries the current
 * account context. Outside a context it throws `TENANT_CONTEXT_MISSING` (fail closed; nothing is read).
 */
export function tenantDb(base: Db, options: TenantDbOptions = {}): Db {
  const open = async <T>(fn: (tx: Db) => Promise<T>): Promise<T> => {
    const ctx = currentAccountContext();
    if (!ctx) throw new AppError('TENANT_CONTEXT_MISSING');
    const txOptions: TransactionOptions = { settings: contextSettings(ctx), role: options.role };
    return base.transaction(fn, txOptions);
  };
  return {
    query<T extends object>(text: string, params?: readonly unknown[]) {
      return open((tx) => tx.query<T>(text, params));
    },
    transaction<T>(fn: (tx: Db) => Promise<T>) {
      return open(fn);
    },
  };
}
