import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  contextSettings,
  currentAccountContext,
  runInRequestScope,
  setAmbientContextForTests,
  setRequestAccountContext,
  tenantDb,
  withAccountContext,
  type AccountContext,
} from './context';
import type { Db, TransactionOptions } from './types';

const A: AccountContext = {
  accountId: '11111111-1111-4111-8111-111111111111',
  userId: '22222222-2222-4222-8222-222222222222',
  actor: 'member',
};
const B: AccountContext = {
  accountId: '33333333-3333-4333-8333-333333333333',
  userId: '44444444-4444-4444-8444-444444444444',
  actor: 'job',
};

/** A fake base Db that records the options of every transaction the tenant Db opens. */
function recordingDb() {
  const opened: TransactionOptions[] = [];
  const base: Db = {
    async query() {
      throw new Error('the tenant Db must open a transaction first');
    },
    async transaction(fn, options = {}) {
      opened.push(options);
      return fn({ query: async () => [{ ok: 1 }], transaction: (inner) => inner(base) } as Db);
    },
  };
  return { base, opened };
}

afterEach(() => setAmbientContextForTests(undefined));

describe('CR-020 C1 ADR-022 §2 account context (withAccountContext)', () => {
  it('US-119 EC-184 the tenant Db refuses every statement without a context (TENANT_CONTEXT_MISSING)', async () => {
    const { base, opened } = recordingDb();
    const db = tenantDb(base);
    await expect(db.query('select 1')).rejects.toMatchObject({ code: 'TENANT_CONTEXT_MISSING' });
    await expect(db.transaction(async () => 1)).rejects.toMatchObject({ code: 'TENANT_CONTEXT_MISSING' });
    expect(opened).toEqual([]);
  });

  it('US-119 SEC-071 each statement runs in a transaction that sets the three settings as values', async () => {
    const { base, opened } = recordingDb();
    const db = tenantDb(base, { role: 'msq_app' });
    await withAccountContext(A, () => db.query('select 1'));
    expect(opened).toEqual([
      {
        role: 'msq_app',
        settings: { 'app.user_id': A.userId, 'app.account_id': A.accountId, 'app.actor': 'member' },
      },
    ]);
    expect(contextSettings(B)).toEqual({
      'app.user_id': B.userId,
      'app.account_id': B.accountId,
      'app.actor': 'job',
    });
  });

  it('US-119 contexts nest and never leak between concurrent work', async () => {
    const seen: (string | undefined)[] = [];
    await Promise.all([
      withAccountContext(A, async () => {
        await new Promise((r) => setTimeout(r, 5));
        seen.push(currentAccountContext()?.accountId);
      }),
      withAccountContext(B, async () => {
        seen.push(currentAccountContext()?.accountId);
        await withAccountContext(A, async () => seen.push(currentAccountContext()?.accountId));
        seen.push(currentAccountContext()?.accountId);
      }),
    ]);
    expect(seen).toEqual([B.accountId, A.accountId, B.accountId, A.accountId]);
    expect(currentAccountContext()).toBeUndefined();
  });

  it('US-119 a context with an invalid id or actor is refused before any query', async () => {
    await expect(withAccountContext({ ...A, accountId: 'x' }, async () => 1)).rejects.toThrow();
    await expect(withAccountContext({ ...A, actor: 'staff' as never }, async () => 1)).rejects.toThrow();
    await expect(withAccountContext({ ...A, userId: "1' or true --" }, async () => 1)).rejects.toMatchObject({
      code: 'TENANT_CONTEXT_MISSING',
    });
  });

  it('US-119 a request scope starts empty; the session guard fills it for the rest of the request only', async () => {
    const { base } = recordingDb();
    const db = tenantDb(base);
    await runInRequestScope(async () => {
      await expect(db.query('select 1')).rejects.toMatchObject({ code: 'TENANT_CONTEXT_MISSING' });
      setRequestAccountContext(A);
      expect(currentAccountContext()).toEqual(A);
      await expect(db.query('select 1')).resolves.toEqual([{ ok: 1 }]);
    });
    expect(currentAccountContext()).toBeUndefined();
    expect(() => setRequestAccountContext(A)).toThrow();
  });

  it('the test-only ambient context is never used inside a request or job scope', async () => {
    setAmbientContextForTests(A);
    expect(currentAccountContext()).toEqual(A);
    await runInRequestScope(async () => expect(currentAccountContext()).toBeUndefined());
    await withAccountContext(B, async () => expect(currentAccountContext()).toEqual(B));
  });
});

describe('NFR-032 a second copy of the module (as the bundler makes for pages and routes) shares the context', () => {
  it('a page holder registered in one copy is used by the tenant Db of another copy', async () => {
    const first = await import('./context');
    vi.resetModules();
    const second = await import('./context');
    expect(second).not.toBe(first);
    let held: AccountContext | undefined;
    first.registerContextHolder({ get: () => held, set: (ctx) => (held = ctx) });
    try {
      first.setRequestAccountContext(A);
      const { base, opened } = recordingDb();
      await second.tenantDb(base).query('select 1');
      expect(opened[0]?.settings).toEqual(contextSettings(A));
      expect(await second.runInRequestScope(async () => second.currentAccountContext())).toBeUndefined();
    } finally {
      first.registerContextHolder(undefined);
    }
  });
});
