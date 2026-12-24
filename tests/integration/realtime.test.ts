import { createHmac } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { POST as realtimeToken } from '@/app/api/v1/realtime/token/route';
import { setContainerForTests } from '@/app/_server/container';

import { contractErrors } from '../support/openapi';
import { seedAccount } from './support/db';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/** API-044 and the Realtime read policy (ADR-017, US-013). */

const SECRET = 'test-only-jwt-secret-0123456789abcdef0123';
let app: TestApp;
let cookie: string;

beforeAll(async () => {
  app = await createTestApp({ SUPABASE_JWT_SECRET: SECRET });
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});

function decode(part: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

describe('API-044 Realtime token', () => {
  it('US-013 API-044 a signed, 10-minute token with the read-only role for the owner’s topics', async () => {
    setContainerForTests(app.container);
    const res = await call(realtimeToken, apiRequest('POST', '/realtime/token', { cookie }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { token: string; expiresAt: string; channels: string[] };
    expect(contractErrors('RealtimeToken', body)).toEqual([]);
    const [head, payload, signature] = body.token.split('.');
    expect(createHmac('sha256', SECRET).update(`${head}.${payload}`).digest('base64url')).toBe(signature);
    expect(decode(head!)).toEqual({ alg: 'HS256', typ: 'JWT' });
    const claims = decode(payload!);
    expect(claims).toMatchObject({ sub: app.owner.userId, role: 'msq_realtime', aud: 'authenticated' });
    expect(Number(claims.exp) - Number(claims.iat)).toBe(600);
    expect(new Date(body.expiresAt).getTime()).toBe(app.clock.now().getTime() + 600_000);
    expect(body.channels).toEqual(['thread:*', `notifications:${app.owner.accountId}:${app.owner.userId}`]);
  });

  it('API-044 needs the session and the CSRF header', async () => {
    setContainerForTests(app.container);
    expect((await call(realtimeToken, apiRequest('POST', '/realtime/token'))).status).toBe(401);
    expect(
      (await call(realtimeToken, apiRequest('POST', '/realtime/token', { cookie, csrf: false }))).status,
    ).toBe(403);
  });
});

describe('Realtime policy on realtime.messages (role msq_realtime)', () => {
  async function asRealtime<T>(userId: string, topic: string, sql: string): Promise<T[]> {
    return app.pg.transaction(async (tx) => {
      await tx.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: userId })]);
      await tx.query(`select set_config('realtime.topic', $1, true)`, [topic]);
      await tx.exec('set local role msq_realtime');
      return (await tx.query<T>(sql)).rows;
    });
  }

  it('ADR-017 the owner reads broadcasts of their own threads only; nobody can send with the token', async () => {
    const [own] = (
      await app.pg.query<{ id: string }>(
        `insert into public.thread (account_id, owner_user_id) values ($1, $2) returning id`,
        [app.owner.accountId, app.owner.userId],
      )
    ).rows;
    const other = await seedAccount(app.pg, 'Other', 'other@example.test');
    const [foreign] = (
      await app.pg.query<{ id: string }>(
        `insert into public.thread (account_id, owner_user_id) values ($1, $2) returning id`,
        [other.accountId, other.userId],
      )
    ).rows;
    for (const t of [own!.id, foreign!.id]) {
      await app.pg.query(
        `insert into realtime.messages (topic, extension, event, payload, private) values ($1, 'broadcast', 'message.delta', '{}', true)`,
        [`thread:${t}`],
      );
    }
    const mine = await asRealtime<{ topic: string }>(
      app.owner.userId,
      `thread:${own!.id}`,
      `select topic from realtime.messages`,
    );
    // Realtime authorises the join of the topic being joined (realtime.topic()), as Supabase does.
    expect(mine).toHaveLength(2);
    const theirs = await asRealtime(
      app.owner.userId,
      `thread:${foreign!.id}`,
      `select topic from realtime.messages`,
    );
    expect(theirs).toEqual([]);
    await expect(
      asRealtime(
        app.owner.userId,
        `thread:${own!.id}`,
        `insert into realtime.messages (topic, extension) values ('x', 'broadcast')`,
      ),
    ).rejects.toThrow();
    await expect(
      asRealtime(app.owner.userId, `thread:${own!.id}`, `select * from public.thread`),
    ).rejects.toThrow();
    const notifications = await asRealtime(
      app.owner.userId,
      `notifications:${app.owner.accountId}`,
      `select app.realtime_topic_allowed('notifications:${app.owner.accountId}') as ok`,
    );
    expect(notifications).toEqual([{ ok: true }]);
  });
});
