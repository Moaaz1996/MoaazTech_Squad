import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as signIn } from '@/app/api/v1/auth/sign-in/route';
import { POST as runJob } from '@/app/api/v1/internal/jobs/[jobId]/run/route';
import { POST as tick } from '@/app/api/v1/internal/jobs/tick/route';
import { GET as listNotifications } from '@/app/api/v1/notifications/route';
import { POST as markRead } from '@/app/api/v1/notifications/[notificationId]/read/route';
import { POST as readAll } from '@/app/api/v1/notifications/read-all/route';
import { GET as getPrefs, PUT as putPrefs } from '@/app/api/v1/settings/notification-preferences/route';
import { PATCH as patchSettings } from '@/app/api/v1/settings/route';
import { POST as emailWebhook } from '@/app/api/v1/webhooks/email/route';
import { setContainerForTests } from '@/app/_server/container';
import { signedHeaders, svixSign } from '@/lib/crypto/request-signature';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, OWNER_EMAIL, signInOwner, type TestApp } from './support/app';

/**
 * Slice 5: US-039 (channels per type, notification centre, 90-day history), US-040 (e-mail to the verified
 * address, bounces), RULE-044 retries and fallback through the job runner (API-108/109), TD-010 lockout e-mail.
 * Fake e-mail and Telegram adapters; no network.
 */

const JOB_SECRET = 'test-only-job-hmac-secret-0123456789abcdef';
const WEBHOOK_SECRET = `whsec_${Buffer.from('test-only-webhook-signing-key').toString('base64')}`;
const MINUTE = 60_000;

let app: TestApp;
let cookie: string;

interface NotificationView {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  deliveries: { channel: string; status: string; attempts: number; lastErrorCode: string | null }[];
}

beforeAll(async () => {
  app = await createTestApp({ JOB_HMAC_SECRET: JOB_SECRET, RESEND_WEBHOOK_SECRET: WEBHOOK_SECRET });
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.settle();
  app.email.reset();
  app.telegram.reset();
  await app.db.query(`delete from public.notification`);
  await app.db.query(`delete from ops.job`);
  await app.db.query(`delete from public.channel_link`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.db.query(`update public.notification_preference set enabled = (channel = 'in_app')`);
  await app.db.query(`update public.owner_settings set report_language = 'en'`);
  await app.db.query(`update auth.users set email_confirmed_at = now()`);
  await app.db.query(`update public.account set status = 'active'`);
});

function notify(input: Partial<Parameters<TestApp['container']['notifications']['notify']>[0]> = {}) {
  return app.container.notifications.notify({
    accountId: app.owner.accountId,
    type: 'system_alert',
    template: 'jobFailed',
    params: { task: 'test' },
    ...input,
  });
}

async function centre(query = ''): Promise<{ items: NotificationView[]; nextCursor: string | null }> {
  const res = await call(listNotifications, apiRequest('GET', `/notifications${query}`, { cookie }));
  expect(res.status).toBe(200);
  return (await res.json()) as { items: NotificationView[]; nextCursor: string | null };
}

async function setPrefs(items: { type: string; channel: string; enabled: boolean }[]): Promise<Response> {
  return call(putPrefs, apiRequest('PUT', '/settings/notification-preferences', { cookie, body: { items } }));
}

async function linkTelegram(): Promise<void> {
  await app.db.query(
    `insert into public.channel_link (account_id, channel, external_user_id) values ($1, 'telegram', $2)`,
    [app.owner.accountId, `tg-${randomUUID()}`],
  );
}

describe('US-039 notification preferences (API-011, API-012)', () => {
  it('US-039 TC-126 in-app is always on and cannot be turned off (RULE-038)', async () => {
    const res = await call(getPrefs, apiRequest('GET', '/settings/notification-preferences', { cookie }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: { type: string; channel: string; enabled: boolean }[] };
    expect(contractErrors('NotificationPreferences', body)).toEqual([]);
    expect(body.items).toHaveLength(12);
    expect(body.items.filter((i) => i.channel === 'in_app').every((i) => i.enabled)).toBe(true);
    const saved = await setPrefs([{ type: 'reminder', channel: 'in_app', enabled: false }]);
    expect(saved.status).toBe(200);
    const after = (await saved.json()) as typeof body;
    expect(after.items.find((i) => i.type === 'reminder' && i.channel === 'in_app')?.enabled).toBe(true);
  });

  it('US-039 Telegram can be chosen only with an active link (422 CHANNEL_NOT_LINKED)', async () => {
    const res = await setPrefs([{ type: 'reminder', channel: 'telegram', enabled: true }]);
    expect(res.status).toBe(422);
    expect(((await res.json()) as { code: string }).code).toBe('CHANNEL_NOT_LINKED');
    await linkTelegram();
    expect((await setPrefs([{ type: 'reminder', channel: 'telegram', enabled: true }])).status).toBe(200);
  });

  it('US-039 TC-125 each type uses its channels plus in-app; the daily report setting follows', async () => {
    await linkTelegram();
    const res = await setPrefs([
      { type: 'daily_report', channel: 'telegram', enabled: true },
      { type: 'daily_report', channel: 'email', enabled: true },
      { type: 'reminder', channel: 'telegram', enabled: true },
      { type: 'whatsapp' as never, channel: 'email', enabled: true },
    ]);
    expect(res.status).toBe(400); // no WhatsApp or Teams option (v2)
    expect(
      (
        await setPrefs([
          { type: 'daily_report', channel: 'telegram', enabled: true },
          { type: 'daily_report', channel: 'email', enabled: true },
          { type: 'reminder', channel: 'telegram', enabled: true },
        ])
      ).status,
    ).toBe(200);
    const [settings] = await app.db.query<{ daily_report_channels: string[] }>(
      `select daily_report_channels from public.owner_settings`,
    );
    expect(settings?.daily_report_channels).toEqual(['in_app', 'email', 'telegram']);

    await notify({ type: 'daily_report' });
    await notify({ type: 'reminder' });
    await app.settle();
    const { items } = await centre();
    const channels = (type: string) =>
      items
        .find((n) => n.type === type)!
        .deliveries.map((d) => `${d.channel}:${d.status}`)
        .sort();
    expect(channels('daily_report')).toEqual(['email:sent', 'in_app:sent', 'telegram:sent']);
    expect(channels('reminder')).toEqual(['in_app:sent', 'telegram:sent']);
    expect(app.email.sent).toHaveLength(1);
    expect(app.telegram.sent).toHaveLength(2);
  });

  it('US-039 the settings daily report channels update the preferences (one truth)', async () => {
    const res = await call(
      patchSettings,
      apiRequest('PATCH', '/settings', {
        cookie,
        body: { dailyReport: { enabled: true, time: '21:00', channels: ['in_app', 'email'] } },
      }),
    );
    expect(res.status).toBe(200);
    const prefs = await app.container.settings.getPreferences(app.owner.accountId);
    expect(prefs.items.find((i) => i.type === 'daily_report' && i.channel === 'email')?.enabled).toBe(true);
  });
});

describe('US-039 notification centre (API-094..096)', () => {
  it('US-039 TC-127 shows read/unread state and delivery failures; mark read and read all', async () => {
    await setPrefs([{ type: 'system_alert', channel: 'email', enabled: true }]);
    app.email.fail(1, { status: 'permanent', code: 'DELIVERY_FAILED' });
    const failedId = await notify();
    app.clock.advance(1_000);
    const okId = await notify({ template: 'budget80', params: { spent: 'US$16.00', budget: 'US$20.00' } });
    await app.settle();
    const { items } = await centre();
    expect(items.map((n) => n.id)).toEqual([okId, failedId]);
    for (const item of items) expect(contractErrors('Notification', item)).toEqual([]);
    const failed = items.find((n) => n.id === failedId)!;
    expect(failed.readAt).toBeNull();
    expect(failed.deliveries).toEqual([
      { channel: 'email', status: 'failed', attempts: 1, lastErrorCode: 'DELIVERY_FAILED' },
      { channel: 'in_app', status: 'sent', attempts: 1, lastErrorCode: null },
    ]);
    expect(items.find((n) => n.id === okId)!.title).toBe('80 % of your monthly AI budget used');

    const read = await call(markRead, apiRequest('POST', `/notifications/${failedId}/read`, { cookie }), {
      notificationId: failedId!,
    });
    expect(read.status).toBe(204);
    expect((await centre('?unread=true')).items.map((n) => n.id)).toEqual([okId]);
    expect(await app.container.notifications.unreadCount(app.owner.accountId)).toBe(1);
    const missing = randomUUID();
    expect(
      (
        await call(markRead, apiRequest('POST', `/notifications/${missing}/read`, { cookie }), {
          notificationId: missing,
        })
      ).status,
    ).toBe(404);
    expect((await call(readAll, apiRequest('POST', '/notifications/read-all', { cookie }))).status).toBe(204);
    expect((await centre('?unread=true')).items).toEqual([]);
  });

  it('FR-113 TC-320 a created notification is announced on notifications:<account> with ids only', async () => {
    app.notificationEvents.length = 0;
    const id = await notify({ type: 'reminder', template: 'jobFailed', params: { task: 'secret title' } });
    expect(app.notificationEvents).toEqual([
      { accountId: app.owner.accountId, payload: { notificationId: id, type: 'reminder' } },
    ]);
    // No text or other personal data goes over Realtime; a deduplicated repeat sends nothing.
    expect(JSON.stringify(app.notificationEvents)).not.toContain('secret title');
    await notify({ dedupeKey: 'once' });
    await notify({ dedupeKey: 'once' });
    expect(app.notificationEvents).toHaveLength(2);
  });

  it('EC-107 TC-320 "Mark all read" marks what existed when it was pressed; a newer notification stays unread', async () => {
    await notify({ dedupeKey: 'shown-1' });
    await notify({ dedupeKey: 'shown-2' });
    // Created a moment after the request is made (the clock stands still in tests).
    await app.db.query(
      `insert into public.notification (account_id, type, title, created_at)
       values ($1, 'reminder', 'Arrived meanwhile', $2)`,
      [app.owner.accountId, new Date(app.clock.now().getTime() + 1_000)],
    );
    expect(await app.container.notifications.unreadCount(app.owner.accountId)).toBe(3);
    expect((await call(readAll, apiRequest('POST', '/notifications/read-all', { cookie }))).status).toBe(204);
    const unread = await centre('?unread=true');
    expect(unread.items.map((n) => n.title)).toEqual(['Arrived meanwhile']);
    expect(await app.container.notifications.unreadCount(app.owner.accountId)).toBe(1);
  });

  it('US-039 pages with a cursor, newest first', async () => {
    for (let i = 0; i < 3; i++) {
      await notify({ dedupeKey: `page-${i}` });
      app.clock.advance(1_000);
    }
    const first = await centre('?limit=2');
    expect(first.items).toHaveLength(2);
    const second = await centre(`?limit=2&cursor=${first.nextCursor}`);
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    expect(
      (await call(listNotifications, apiRequest('GET', '/notifications?cursor=x', { cookie }))).status,
    ).toBe(400);
  });

  it('US-039 a dedupe key creates the alert once', async () => {
    expect(await notify({ dedupeKey: 'once' })).not.toBeNull();
    expect(await notify({ dedupeKey: 'once' })).toBeNull();
  });

  it('US-051 RULE-055 notifications use the report language', async () => {
    await app.db.query(`update public.owner_settings set report_language = 'ar'`);
    await notify({ template: 'budget80', params: { spent: 'US$16.00', budget: 'US$20.00' } });
    expect((await centre()).items[0]!.title).toBe('استُخدم 80 % من ميزانية الذكاء الاصطناعي الشهرية');
  });

  it('US-039 TC-191 RULE-072 history older than 90 days is deleted; what it was about is unchanged', async () => {
    const [reminder] = await app.db.query<{ id: string }>(
      `insert into public.reminder (account_id, text, due_at, time_zone) values ($1, 'Call the bank', $2, 'Asia/Riyadh')
       returning id`,
      [app.owner.accountId, app.clock.now()],
    );
    const [task] = await app.db.query<{ id: string }>(
      `insert into public.task (account_id, title) values ($1, 'File the report') returning id`,
      [app.owner.accountId],
    );
    const at = (days: number) => new Date(app.clock.now().getTime() - days * 86_400_000);
    const insert = (days: number, sourceId: string) =>
      app.db.query<{ id: string }>(
        `insert into public.notification (account_id, type, title, source_type, source_id, created_at)
         values ($1, 'reminder', $2, 'reminder', $3, $4) returning id`,
        [app.owner.accountId, `${days} days`, sourceId, at(days)],
      );
    const [kept] = await insert(89, reminder!.id);
    await insert(90, task!.id);
    expect((await centre()).items.map((n) => n.id)).toEqual([kept!.id]); // hidden at once
    await app.tick(); // nightly job
    const left = await app.db.query<{ title: string }>(`select title from public.notification`);
    expect(left).toEqual([{ title: '89 days' }]);
    expect((await app.db.query(`select 1 from public.reminder where id = $1`, [reminder!.id])).length).toBe(
      1,
    );
    expect((await app.db.query(`select 1 from public.task where id = $1`, [task!.id])).length).toBe(1);
    await app.db.query(`delete from public.reminder`);
    await app.db.query(`delete from public.task`);
  });
});

describe('US-040 e-mail notifications', () => {
  it('US-040 TC-128 RULE-046 no e-mail to an unverified address; in-app only', async () => {
    await setPrefs([{ type: 'reminder', channel: 'email', enabled: true }]);
    await app.db.query(`update auth.users set email_confirmed_at = null`);
    await notify({ type: 'reminder' });
    await app.settle();
    expect(app.email.attempts).toHaveLength(0);
    const [item] = (await centre()).items;
    expect(item!.deliveries).toEqual([
      { channel: 'email', status: 'failed', attempts: 0, lastErrorCode: 'EMAIL_NOT_VERIFIED' },
      { channel: 'in_app', status: 'sent', attempts: 1, lastErrorCode: null },
    ]);
  });

  it('US-040 sends to the verified address with a link into the app in the report language', async () => {
    await setPrefs([{ type: 'system_alert', channel: 'email', enabled: true }]);
    await notify({ link: '/settings/ai' });
    await app.settle();
    expect(app.email.sent[0]).toMatchObject({ to: OWNER_EMAIL });
    expect(app.email.sent[0]!.message.link).toBe('https://msq.test/en/settings/ai');
  });

  function webhook(body: string, secret = WEBHOOK_SECRET): Request {
    const ts = String(Math.floor(app.clock.now().getTime() / 1000));
    return new Request('https://msq.test/api/v1/webhooks/email', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'svix-id': 'msg_test_1',
        'svix-timestamp': ts,
        'svix-signature': `v1,${svixSign(secret, 'msg_test_1', ts, body)}`,
      },
      body,
    });
  }

  it('US-040 TC-129 EC-055 a bounced e-mail shows an in-app alert to fix the address', async () => {
    await setPrefs([{ type: 'system_alert', channel: 'email', enabled: true }]);
    await notify();
    await app.settle();
    const providerId = app.email.sent[0]!.providerMessageId;
    app.clock.advance(1_000);
    const body = JSON.stringify({ type: 'email.bounced', created_at: 'x', data: { email_id: providerId } });
    expect((await call(emailWebhook, webhook(body))).status).toBe(204);
    expect((await call(emailWebhook, webhook(body))).status).toBe(204); // repeated event: one alert
    await app.settle();
    const { items } = await centre();
    expect(items[0]).toMatchObject({ title: 'E-mail notification not delivered', link: '/settings' });
    // The alert itself is never e-mailed to the bouncing address.
    expect(items[0]!.deliveries.map((d) => d.channel)).toEqual(['in_app']);
    expect(items.filter((n) => n.title === 'E-mail notification not delivered')).toHaveLength(1);
    expect(items[1]!.deliveries.find((d) => d.channel === 'email')).toMatchObject({
      status: 'failed',
      lastErrorCode: 'EMAIL_BOUNCED',
    });
  });

  it('US-040 API-101 refuses a wrong signature and ignores unrelated events', async () => {
    const other = `whsec_${Buffer.from('another-key').toString('base64')}`;
    const res = await call(emailWebhook, webhook('{"type":"email.bounced","data":{}}', other));
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code: string }).code).toBe('WEBHOOK_SIGNATURE_INVALID');
    expect((await call(emailWebhook, webhook('{"type":"email.delivered","data":{}}'))).status).toBe(204);
    expect((await call(emailWebhook, webhook('not json'))).status).toBe(204);
  });

  it('US-001 TC-004 TD-010 the lockout alert is e-mailed by the job runner', async () => {
    await app.db.query(`delete from ops.login_attempt`);
    for (let i = 0; i < 5; i++) {
      await call(
        signIn,
        apiRequest('POST', '/auth/sign-in', {
          body: { email: OWNER_EMAIL, password: 'wrong password!' },
          csrf: false,
          ip: '203.0.113.9',
        }),
      );
    }
    await app.tick();
    expect(app.email.sent.map((s) => s.message.title)).toEqual([
      'Sign-in locked for 15 minutes after 5 failed attempts',
    ]);
    const [job] = await app.db.query<{ status: string }>(
      `select status from ops.job where kind = 'email.lockout'`,
    );
    expect(job?.status).toBe('succeeded');
    await app.db.query(`delete from ops.auth_lockout`);
    await app.db.query(`delete from ops.login_attempt`);
  });
});

describe('RULE-044 retries and fallback (TC-145, EC-013, EC-060)', () => {
  async function runRetries(times: number): Promise<void> {
    for (const wait of [1, 4, 9].slice(0, times)) {
      app.clock.advance(wait * MINUTE);
      await app.tick();
    }
  }

  it('US-045 TC-145 a channel down: 3 retries within 15 minutes, then e-mail and in-app, failure shown', async () => {
    await linkTelegram();
    await setPrefs([{ type: 'reminder', channel: 'telegram', enabled: true }]);
    app.telegram.fail(10);
    const started = app.clock.now().getTime();
    await notify({ type: 'reminder' });
    await app.settle();
    await runRetries(3);
    expect(app.telegram.attempts).toHaveLength(4); // 1 + 3 retries
    expect(app.clock.now().getTime() - started).toBeLessThanOrEqual(15 * MINUTE);
    expect(app.email.sent).toHaveLength(1); // fallback
    const [item] = (await centre()).items;
    expect(item!.deliveries).toEqual([
      { channel: 'email', status: 'sent', attempts: 1, lastErrorCode: null },
      { channel: 'in_app', status: 'sent', attempts: 1, lastErrorCode: null },
      { channel: 'telegram', status: 'fallback_used', attempts: 4, lastErrorCode: 'DELIVERY_FAILED' },
    ]);
  });

  it('RULE-044 a retry that succeeds stops the retries', async () => {
    await setPrefs([{ type: 'system_alert', channel: 'email', enabled: true }]);
    app.email.fail(1);
    await notify();
    await app.settle();
    expect((await centre()).items[0]!.deliveries[0]).toMatchObject({ status: 'retrying', attempts: 1 });
    await runRetries(1);
    expect((await centre()).items[0]!.deliveries[0]).toMatchObject({ status: 'sent', attempts: 2 });
  });

  it('EC-060 e-mail failing for good leaves the notification in-app with the failure shown', async () => {
    await setPrefs([{ type: 'reminder', channel: 'email', enabled: true }]);
    app.email.fail(10);
    await notify({ type: 'reminder' });
    await app.settle();
    await runRetries(3);
    const [item] = (await centre()).items;
    expect(item!.deliveries).toEqual([
      { channel: 'email', status: 'failed', attempts: 4, lastErrorCode: 'DELIVERY_FAILED' },
      { channel: 'in_app', status: 'sent', attempts: 1, lastErrorCode: null },
    ]);
    // No "background task failed" alert for deliveries: the fallback is the alert.
    expect((await centre()).items).toHaveLength(1);
  });
});

describe('job runner (API-108, API-109, ADR-007)', () => {
  function signed(path: string, body: string, secret = JOB_SECRET): Request {
    return new Request(`https://msq.test/api/v1${path}`, {
      method: 'POST',
      headers: signedHeaders(secret, body, app.clock.now()),
      body,
    });
  }

  it('API-108 the tick needs a valid HMAC signature and returns the claimed count', async () => {
    const bad = await call(tick, signed('/internal/jobs/tick', '{}', 'wrong-secret-0123456789abcdef0123'));
    expect(bad.status).toBe(401);
    expect(((await bad.json()) as { code: string }).code).toBe('WEBHOOK_SIGNATURE_INVALID');
    const unsigned = await call(
      tick,
      new Request('https://msq.test/api/v1/internal/jobs/tick', { method: 'POST', body: '{}' }),
    );
    expect(unsigned.status).toBe(401);
    const ok = await call(tick, signed('/internal/jobs/tick', '{}'));
    expect(ok.status).toBe(200);
    const result = (await ok.json()) as { claimed: number };
    expect(contractErrors('TickResult', result)).toEqual([]);
    expect(result.claimed).toBeGreaterThanOrEqual(1); // nightly + hourly maintenance
    await app.settle();
    const kinds = await app.db.query<{ kind: string; status: string }>(
      `select kind, status from ops.job order by kind`,
    );
    expect(kinds).toEqual([
      { kind: 'maintenance.hourly', status: 'succeeded' },
      { kind: 'maintenance.nightly', status: 'succeeded' },
    ]);
    // Recurring jobs are created once per day / hour.
    await app.tick();
    expect((await app.db.query(`select 1 from ops.job`)).length).toBe(2);
  });

  it('API-109 runs only with the current lock token (409), unknown jobs are 404', async () => {
    const jobId = (await app.container.jobs.enqueue(app.db, {
      accountId: app.owner.accountId,
      kind: 'maintenance.hourly',
    }))!;
    const [claim] = await app.db.query<{ lock_token: string }>(
      `update ops.job set status = 'running', lock_token = gen_random_uuid(), attempts = 1,
         locked_until = $2::timestamptz + interval '6 minutes'
       where id = $1 returning lock_token`,
      [jobId, app.clock.now()],
    );
    const stale = await call(
      runJob,
      signed(`/internal/jobs/${jobId}/run`, JSON.stringify({ lockToken: randomUUID() })),
      { jobId },
    );
    expect(stale.status).toBe(409);
    const ok = await call(
      runJob,
      signed(`/internal/jobs/${jobId}/run`, JSON.stringify({ lockToken: claim!.lock_token })),
      { jobId },
    );
    expect(ok.status).toBe(200);
    const result = await ok.json();
    expect(contractErrors('JobRunResult', result)).toEqual([]);
    expect(result).toEqual({ jobId, status: 'succeeded', nextRunAt: null });
    const unknown = randomUUID();
    expect(
      (
        await call(
          runJob,
          signed(`/internal/jobs/${unknown}/run`, JSON.stringify({ lockToken: randomUUID() })),
          {
            jobId: unknown,
          },
        )
      ).status,
    ).toBe(404);
    expect((await call(runJob, signed(`/internal/jobs/${jobId}/run`, '{}'), { jobId })).status).toBe(400);
  });

  it('ADR-007 a job whose lock expired is claimed again; a job out of attempts is dead and alerted', async () => {
    const jobId = (await app.container.jobs.enqueue(app.db, {
      accountId: app.owner.accountId,
      kind: 'kb.from_document',
      payload: { nonsense: true },
      maxAttempts: 2,
    }))!;
    // A crashed run: running with an expired lock.
    await app.db.query(
      `update ops.job set status = 'running', attempts = 1, lock_token = gen_random_uuid(),
         locked_until = $2::timestamptz - interval '1 second' where id = $1`,
      [jobId, app.clock.now()],
    );
    await app.tick();
    // Re-claimed (attempt 2); the invalid payload fails permanently, without retries.
    const [job] = await app.db.query<{ status: string; attempts: number; last_error_code: string }>(
      `select status, attempts, last_error_code from ops.job where id = $1`,
      [jobId],
    );
    expect(job).toEqual({ status: 'failed', attempts: 2, last_error_code: 'INVALID_PAYLOAD' });

    const dying = (await app.container.jobs.enqueue(app.db, {
      accountId: app.owner.accountId,
      kind: 'chat.run_thread',
      payload: { threadId: randomUUID() },
      maxAttempts: 1,
    }))!;
    await app.db.query(
      `update ops.job set status = 'running', attempts = 1, lock_token = gen_random_uuid(),
         locked_until = $2::timestamptz - interval '1 second' where id = $1`,
      [dying, app.clock.now()],
    );
    await app.tick();
    const [dead] = await app.db.query<{ status: string }>(`select status from ops.job where id = $1`, [
      dying,
    ]);
    expect(dead?.status).toBe('dead');
    expect((await centre()).items.map((n) => n.title)).toContain('A background task failed');
  });

  it('RULE-062 jobs of an account being deleted are never claimed', async () => {
    await app.container.jobs.enqueue(app.db, { accountId: app.owner.accountId, kind: 'maintenance.hourly' });
    await app.db.query(`update public.account set status = 'deleting'`);
    expect(await app.tick()).toBe(0);
    await app.db.query(`update public.account set status = 'active'`);
  });
});
