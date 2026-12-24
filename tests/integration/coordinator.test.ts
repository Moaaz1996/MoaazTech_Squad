import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as agenda } from '@/app/api/v1/agenda/today/route';
import { POST as momTasks } from '@/app/api/v1/meetings/[meetingId]/mom/tasks/route';
import { GET as listNotes, POST as createNote } from '@/app/api/v1/notes/route';
import { DELETE as trashNote, PATCH as patchNote } from '@/app/api/v1/notes/[noteId]/route';
import { POST as act } from '@/app/api/v1/reminders/[reminderId]/actions/route';
import { DELETE as cancel, PATCH as patchReminder } from '@/app/api/v1/reminders/[reminderId]/route';
import { POST as parse } from '@/app/api/v1/reminders/parse/route';
import { GET as listReminders, POST as createReminder } from '@/app/api/v1/reminders/route';
import { DELETE as trashTask, PATCH as patchTask } from '@/app/api/v1/tasks/[taskId]/route';
import { GET as listTasks, POST as createTask } from '@/app/api/v1/tasks/route';
import { POST as restoreItem } from '@/app/api/v1/trash/[itemType]/[itemId]/restore/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { endPlan, givePlan, setCoordinator } from './support/plan';

/**
 * Slice 6 Coordinator: US-033 reminders (API-068..073; RULE-030, RULE-031, RULE-032, RULE-038, EC-037, EC-038,
 * EC-060), US-034 tasks and agenda (API-074..078; RULE-037), US-032 notes (API-079..082; RULE-064). Reminders
 * are delivered by the job runner through NotificationService (fake e-mail channel, no network).
 */

let app: TestApp;
let cookie: string;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const WEEK = 7 * 24 * HOUR;
/** Times in the tests are written for Saturday 2026-11-21 12:00 Riyadh; each test runs whole weeks later. */
const BASE = Date.parse('2026-11-21T09:00:00Z');
let shift = 0;
const T = (iso: string) => new Date(Date.parse(iso) + shift).toISOString();

interface Reminder {
  id: string;
  text: string;
  dueAt: string;
  status: string;
  snoozedUntil: string | null;
  channels: string[];
  advanceNotices: number[];
  createdVia: string;
}

beforeAll(async () => {
  // The clock moves by days inside a test; sessions must not expire on their own here (RULE-065 is tested in auth).
  app = await createTestApp({ SESSION_IDLE_MINUTES: '200000', SESSION_MAX_HOURS: '200000' });
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.settle();
  app.email.reset();
  app.models.reset();
  for (const table of [
    'public.reminder',
    'public.task',
    'public.note',
    'public.notification',
    'ops.job',
    'ops.idempotency_key',
    'ops.rate_limit_bucket',
    'public.channel_link',
    'public.ai_connection',
  ]) {
    await app.db.query(`delete from ${table}`);
  }
  await app.db.query(`update public.notification_preference set enabled = (channel = 'in_app')`);
  await app.db.query(`update public.owner_settings set time_zone = 'Asia/Riyadh', report_language = 'en'`);
  // Each test starts on a Saturday 12:00 in Riyadh, after the previous test's clock moves.
  const now = app.clock.now().getTime();
  const weeks = Math.floor((now - BASE) / WEEK) + 1;
  setNow(new Date(BASE + weeks * WEEK).toISOString());
  shift = weeks * WEEK;
  // A fresh session (RULE-065 idle timeout after the clock moved).
  cookie = await signInOwner(app);
});

/** Sets the test clock to an instant (it only moves forward in a test). */
function setNow(instant: string): void {
  const delta = new Date(instant).getTime() - app.clock.now().getTime();
  if (delta < 0) throw new Error('clock cannot go back');
  app.clock.advance(delta);
}

async function post(handler: Parameters<typeof call>[0], path: string, body: unknown, params = {}) {
  return call(
    handler,
    apiRequest('POST', path, { cookie, body, headers: { 'idempotency-key': randomUUID() } }),
    params,
  );
}

async function newReminder(body: Record<string, unknown>): Promise<Reminder> {
  const res = await post(createReminder, '/reminders', body);
  expect(res.status).toBe(201);
  const json = (await res.json()) as Reminder;
  expect(contractErrors('Reminder', json)).toEqual([]);
  return json;
}

async function reminderTitles(): Promise<string[]> {
  const rows = await app.db.query<{ title: string }>(
    `select title from public.notification where type = 'reminder' order by created_at, title`,
  );
  return rows.map((r) => r.title);
}

/** Moves the clock to `instant` and runs one scheduler tick. */
async function tickAt(instant: string): Promise<void> {
  setNow(instant);
  await app.tick();
}

describe('US-033 reminders in natural language (API-069, API-070)', () => {
  it('US-033 TC-105 "tomorrow at 09:00" is delivered at 09:00 on the chosen channels and in-app', async () => {
    await app.db.query(
      `insert into public.notification_preference (account_id, type, channel, enabled) values ($1, 'reminder', 'email', true)
       on conflict (account_id, type, channel) do update set enabled = true`,
      [app.owner.accountId],
    );
    const p = await post(parse, '/reminders/parse', {
      text: '@Coordinator remind me tomorrow at 09:00 to call the bank',
    });
    expect(p.status).toBe(200);
    const parsed = (await p.json()) as {
      text: string;
      dueAt: string;
      ambiguous: boolean;
      interpretation: string;
    };
    expect(contractErrors('ParseReminderResponse', parsed)).toEqual([]);
    expect(parsed).toMatchObject({ text: 'call the bank', ambiguous: false });
    expect(parsed.interpretation).toBe('Tomorrow 09:00 (Asia/Riyadh)');
    // Nothing is saved by the parser (RULE-032).
    expect(await app.db.query(`select 1 from public.reminder`)).toHaveLength(0);

    const reminder = await newReminder({ text: parsed.text, dueAt: parsed.dueAt });
    expect(reminder.channels).toEqual(['in_app', 'email']);
    expect(reminder.createdVia).toBe('web');
    await tickAt(new Date(new Date(parsed.dueAt).getTime() - MINUTE).toISOString());
    expect(await reminderTitles()).toEqual([]);
    // Due at 09:00 Riyadh = 06:00Z; the tick (every 15 s) delivers it well inside 60 s.
    await tickAt(T('2026-11-22T06:00:15Z'));
    expect(await reminderTitles()).toEqual(['Reminder: call the bank']);
    expect(app.email.sent.map((m) => m.message.title)).toEqual(['Reminder: call the bank']);
    const [row] = await app.db.query<{ status: string }>(`select status from public.reminder`);
    expect(row?.status).toBe('delivered');
  });

  it('US-033 TC-106 "at 5" and "next Friday" on a Friday are ambiguous; saved only after confirming', async () => {
    const at5 = (await (
      await post(parse, '/reminders/parse', { text: 'remind me at 5 to send the report' })
    ).json()) as {
      ambiguous: boolean;
      interpretation: string;
      alternatives: string[];
    };
    expect(at5.ambiguous).toBe(true);
    // 12:00 in Riyadh now: 05:00 has passed, so today 17:00 (BRD example).
    expect(at5.interpretation).toBe('Today 17:00 (Asia/Riyadh)');
    expect(at5.alternatives.length).toBeGreaterThan(0);
    setNow(T('2026-11-27T06:00:00Z')); // a Friday
    const friday = (await (
      await post(parse, '/reminders/parse', { text: 'next Friday at 10:00 review' })
    ).json()) as {
      ambiguous: boolean;
    };
    expect(friday.ambiguous).toBe(true);
    expect(await app.db.query(`select 1 from public.reminder`)).toHaveLength(0);
  });

  it('US-033 TC-107 a past time is rejected with an explanation (RULE-030, EC-037)', async () => {
    const res = await post(createReminder, '/reminders', {
      text: 'call',
      dueAt: new Date(app.clock.now().getTime() - 24 * HOUR).toISOString(),
    });
    expect(res.status).toBe(422);
    const problem = (await res.json()) as { code: string; detail: string };
    expect(problem.code).toBe('REMINDER_IN_PAST');
    expect(problem.detail).toMatch(/future/);
    const parsed = (await (
      await post(parse, '/reminders/parse', { text: 'yesterday at 17:00 call' })
    ).json()) as {
      inPast: boolean;
    };
    expect(parsed.inPast).toBe(true);
  });

  it('US-033 DEF-025 the light model reads what the parser cannot; no chat connection → 409 NO_AI_CONNECTION', async () => {
    const res = await post(parse, '/reminders/parse', {
      text: 'remind me about the budget after the holiday',
    });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe('NO_AI_CONNECTION');
    const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-a9F2');
    await app.db.query(
      `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
       values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now())`,
      [app.owner.accountId, secretId],
    );
    await app.db.query(
      `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at)
       select id, account_id, '{"items":[{"id":"light-1"}]}'::jsonb, now() from public.ai_connection`,
    );
    app.models.use({
      chunks: ['{"text": "review the budget", "local": "2026-12-01T10:00", "ambiguous": true}'],
    });
    const ok = await post(parse, '/reminders/parse', {
      text: 'remind me about the budget after the holiday',
    });
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { text: string; dueAt: string; ambiguous: boolean };
    expect(body).toMatchObject({
      text: 'review the budget',
      dueAt: '2026-12-01T07:00:00.000Z',
      ambiguous: true,
    });
    expect(app.models.calls[0]?.system).toMatch(/Asia\/Riyadh/);
    // DEF-025: room for a reasoning model's hidden reasoning before the JSON (200 was all used up on staging).
    expect(app.models.calls[0]?.maxOutputTokens).toBeGreaterThanOrEqual(1000);
  });

  it('DEF-024 DEF-025 "3 mins from now" is read without the light model; an empty model reply is not an error', async () => {
    const res = await post(parse, '/reminders/parse', { text: 'Test email from MoaazTech 3 mins from now' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string; dueAt: string; ambiguous: boolean; inPast: boolean };
    expect(body).toMatchObject({ text: 'Test email from MoaazTech', ambiguous: false, inPast: false });
    expect(Date.parse(body.dueAt) - app.clock.now().getTime()).toBeLessThanOrEqual(3 * MINUTE);
    expect(Date.parse(body.dueAt) - app.clock.now().getTime()).toBeGreaterThan(2 * MINUTE);
    const ar = (await (
      await post(parse, '/reminders/parse', { text: 'ذكرني بعد ربع ساعة بالاتصال' })
    ).json()) as {
      text: string;
      dueAt: string;
    };
    expect(ar.text).toBe('الاتصال');
    expect(Date.parse(ar.dueAt) - app.clock.now().getTime()).toBeGreaterThan(14 * MINUTE);
    expect(app.models.calls).toHaveLength(0);

    // A light model that spends its whole reply on reasoning (no JSON): "no time found", nothing saved.
    const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-a9F2');
    await app.db.query(
      `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
       values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now())`,
      [app.owner.accountId, secretId],
    );
    app.models.use({ chunks: [''], usage: { input: 195, output: 1024 } });
    const none = (await (
      await post(parse, '/reminders/parse', { text: 'remind me about the budget after the holiday' })
    ).json()) as { dueAt: string | null; ambiguous: boolean };
    expect(none).toMatchObject({ dueAt: null, ambiguous: true });
    expect(app.models.calls).toHaveLength(1);
  });

  it('US-033 Telegram as a reminder channel needs an active link (422 CHANNEL_NOT_LINKED)', async () => {
    const res = await post(createReminder, '/reminders', {
      text: 'x',
      dueAt: T('2026-11-22T06:00:00Z'),
      channels: ['telegram'],
    });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { code: string }).code).toBe('CHANNEL_NOT_LINKED');
  });
});

describe('US-033 delivery, notices, snooze and re-send (API-072, job reminder.fire)', () => {
  it('US-033 TC-109 advance notices at 09:00 and 09:45, the reminder at 10:00', async () => {
    await newReminder({ text: 'board call', dueAt: T('2026-11-22T07:00:00Z'), advanceNotices: [60, 15] });
    await tickAt(T('2026-11-22T06:00:05Z'));
    expect(await reminderTitles()).toEqual(['In 1 hour: board call']);
    await tickAt(T('2026-11-22T06:45:05Z'));
    expect(await reminderTitles()).toContain('In 15 minutes: board call');
    await tickAt(T('2026-11-22T07:00:05Z'));
    expect(await reminderTitles()).toContain('Reminder: board call');
    expect(await reminderTitles()).toHaveLength(3);
  });

  it('US-033 TC-108 snooze 1 h at 14:00 → 15:00; ignored → re-sent once at 16:00; never again', async () => {
    const r = await newReminder({ text: 'pay rent', dueAt: T('2026-11-22T11:00:00Z') }); // 14:00 Riyadh
    await tickAt(T('2026-11-22T11:00:05Z'));
    const snoozed = await call(
      act,
      apiRequest('POST', `/reminders/${r.id}/actions`, { cookie, body: { action: 'snooze', snooze: '1h' } }),
      { reminderId: r.id },
    );
    expect(snoozed.status).toBe(200);
    const body = (await snoozed.json()) as Reminder;
    expect(body.status).toBe('scheduled');
    expect(body.snoozedUntil).toBe(T('2026-11-22T12:00:05.000Z'));
    await tickAt(T('2026-11-22T12:00:10Z')); // 15:00
    await tickAt(T('2026-11-22T13:00:15Z')); // 16:00: no action → re-sent once
    await tickAt(T('2026-11-22T16:00:00Z'));
    await tickAt(T('2026-11-23T16:00:00Z'));
    expect(await reminderTitles()).toEqual([
      'Reminder: pay rent',
      'Reminder: pay rent',
      'Reminder (again): pay rent',
    ]);
    // Snoozing a reminder that is not delivered is refused.
    const again = await call(
      act,
      apiRequest('POST', `/reminders/${r.id}/actions`, { cookie, body: { action: 'done' } }),
      { reminderId: r.id },
    );
    expect(again.status).toBe(200);
    const twice = await call(
      act,
      apiRequest('POST', `/reminders/${r.id}/actions`, { cookie, body: { action: 'snooze', snooze: '10m' } }),
      { reminderId: r.id },
    );
    expect(twice.status).toBe(409);
  });

  it('TC-471 EC-233 a reminder due while the plan had ended is not sent late; it is shown as overdue', async () => {
    const missed = await newReminder({ text: 'pay rent', dueAt: T('2026-11-22T11:00:00Z') });
    await newReminder({ text: 'board call', dueAt: T('2026-11-22T15:00:00Z') });
    try {
      await endPlan(app);
      await tickAt(T('2026-11-22T11:00:05Z'));
      expect(await reminderTitles()).toEqual([]);
      await givePlan(app, new Date(T('2026-11-22T13:00:00Z')));
      await tickAt(T('2026-11-22T13:00:05Z'));
      expect(await reminderTitles()).toEqual([]);
      const [row] = await app.db.query<{ status: string }>(
        `select status from public.reminder where id = $1`,
        [missed.id],
      );
      expect(row!.status).toBe('delivered');
      await tickAt(T('2026-11-22T15:00:05Z'));
      expect(await reminderTitles()).toEqual(['Reminder: board call']);
    } finally {
      await givePlan(app);
    }
  });

  it('US-033 done cancels the 1-hour re-send; snooze until tomorrow 09:00 local', async () => {
    const r = await newReminder({ text: 'stretch', dueAt: T('2026-11-22T11:00:00Z') });
    await tickAt(T('2026-11-22T11:00:05Z'));
    const done = await call(
      act,
      apiRequest('POST', `/reminders/${r.id}/actions`, { cookie, body: { action: 'done' } }),
      { reminderId: r.id },
    );
    expect(((await done.json()) as Reminder).status).toBe('done');
    await tickAt(T('2026-11-22T13:00:00Z'));
    expect(await reminderTitles()).toEqual(['Reminder: stretch']);

    const r2 = await newReminder({ text: 'water plants', dueAt: T('2026-11-22T14:00:00Z') });
    await tickAt(T('2026-11-22T14:00:05Z'));
    const tomorrow = await call(
      act,
      apiRequest('POST', `/reminders/${r2.id}/actions`, {
        cookie,
        body: { action: 'snooze', snooze: 'tomorrow_0900' },
      }),
      { reminderId: r2.id },
    );
    expect(((await tomorrow.json()) as Reminder).snoozedUntil).toBe(T('2026-11-23T06:00:00.000Z'));
    const missing = await call(
      act,
      apiRequest('POST', `/reminders/${r2.id}/actions`, { cookie, body: { action: 'snooze' } }),
      { reminderId: r2.id },
    );
    expect(missing.status).toBe(400);
  });

  it('US-033 TC-110 all external channels off → delivered in-app (RULE-038, EC-060)', async () => {
    await newReminder({ text: 'in-app only', dueAt: T('2026-11-22T08:00:00Z'), channels: [] });
    await tickAt(T('2026-11-22T08:00:05Z'));
    const rows = await app.db.query<{ channel: string; status: string }>(
      `select d.channel, d.status from public.notification_delivery d join public.notification n on n.id = d.notification_id
       where n.type = 'reminder'`,
    );
    expect(rows).toEqual([{ channel: 'in_app', status: 'sent' }]);
    expect(app.email.sent).toHaveLength(0);
  });

  it('US-033 edit moves the time (old jobs do nothing); cancel stops it; list by status', async () => {
    const r = await newReminder({ text: 'dentist', dueAt: T('2026-11-22T08:00:00Z') });
    const edited = await call(
      patchReminder,
      apiRequest('PATCH', `/reminders/${r.id}`, {
        cookie,
        body: { dueAt: T('2026-11-22T09:00:00Z'), text: 'dentist!' },
      }),
      { reminderId: r.id },
    );
    expect(edited.status).toBe(200);
    await tickAt(T('2026-11-22T08:00:05Z'));
    expect(await reminderTitles()).toEqual([]);
    await tickAt(T('2026-11-22T09:00:05Z'));
    expect(await reminderTitles()).toEqual(['Reminder: dentist!']);
    const past = await call(
      patchReminder,
      apiRequest('PATCH', `/reminders/${r.id}`, { cookie, body: { dueAt: T('2026-11-20T09:00:00Z') } }),
      { reminderId: r.id },
    );
    expect(past.status).toBe(422);

    const other = await newReminder({ text: 'cancel me', dueAt: T('2026-11-22T12:00:00Z') });
    const del = await call(cancel, apiRequest('DELETE', `/reminders/${other.id}`, { cookie }), {
      reminderId: other.id,
    });
    expect(del.status).toBe(204);
    await tickAt(T('2026-11-22T12:00:05Z'));
    // The cancelled reminder never fires (the earlier one was re-sent once after 1 hour).
    expect(await reminderTitles()).toEqual(['Reminder: dentist!', 'Reminder (again): dentist!']);
    const list = await call(listReminders, apiRequest('GET', '/reminders?status=cancelled', { cookie }));
    const page = (await list.json()) as { items: Reminder[]; nextCursor: string | null };
    expect(contractErrorsForArray('Reminder', page.items)).toEqual([]);
    expect(page.items.map((i) => i.text)).toEqual(['cancel me']);
    const all = await call(listReminders, apiRequest('GET', '/reminders?limit=1', { cookie }));
    const first = (await all.json()) as { items: Reminder[]; nextCursor: string | null };
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const unknown = randomUUID();
    expect(
      (await call(cancel, apiRequest('DELETE', `/reminders/${unknown}`, { cookie }), { reminderId: unknown }))
        .status,
    ).toBe(404);
  });

  it('US-033 DST: a reminder in Europe/Berlin keeps 09:00 local across the October change', async () => {
    await app.db.query(`update public.owner_settings set time_zone = 'Europe/Berlin'`);
    const r = (await (
      await post(parse, '/reminders/parse', { text: 'on 2026-11-30 at 09:00 renew' })
    ).json()) as {
      dueAt: string;
    };
    expect(r.dueAt).toBe('2026-11-30T08:00:00.000Z');
  });
});

describe('US-034 tasks and today (API-074..078; RULE-037)', () => {
  it('US-034 TC-111 defaults Medium / To do; a task without a title is refused', async () => {
    const res = await post(createTask, '/tasks', { title: 'Prepare BRD' });
    expect(res.status).toBe(201);
    const task = (await res.json()) as Record<string, unknown>;
    expect(contractErrors('Task', task)).toEqual([]);
    expect(task).toMatchObject({ priority: 'medium', status: 'todo', overdue: false, dueAt: null });
    for (const title of ['', '   ']) {
      expect((await post(createTask, '/tasks', { title })).status).toBe(400);
    }
    expect((await post(createTask, '/tasks', {})).status).toBe(400);
  });

  it('US-034 overdue: due time passed and not done; filter, edit status, Trash and restore', async () => {
    const old = (await (
      await post(createTask, '/tasks', {
        title: 'Overdue',
        dueAt: T('2026-11-20T10:00:00Z'),
        status: 'in_progress',
      })
    ).json()) as { id: string; overdue: boolean };
    expect(old.overdue).toBe(true);
    await post(createTask, '/tasks', { title: 'Later', dueAt: T('2026-11-28T10:00:00Z'), priority: 'high' });
    const overdue = (await (
      await call(listTasks, apiRequest('GET', '/tasks?overdue=true', { cookie }))
    ).json()) as {
      items: { title: string }[];
    };
    expect(overdue.items.map((t) => t.title)).toEqual(['Overdue']);
    const done = await call(
      patchTask,
      apiRequest('PATCH', `/tasks/${old.id}`, { cookie, body: { status: 'done', dueAt: null } }),
      { taskId: old.id },
    );
    expect((await done.json()) as { overdue: boolean; dueAt: string | null }).toMatchObject({
      overdue: false,
      dueAt: null,
    });
    const byStatus = (await (
      await call(listTasks, apiRequest('GET', '/tasks?status=done', { cookie }))
    ).json()) as {
      items: unknown[];
    };
    expect(contractErrorsForArray('Task', byStatus.items)).toEqual([]);
    expect(byStatus.items).toHaveLength(1);
    expect(
      (await call(trashTask, apiRequest('DELETE', `/tasks/${old.id}`, { cookie }), { taskId: old.id }))
        .status,
    ).toBe(204);
    const trash = (await (await call(listTrash, apiRequest('GET', '/trash', { cookie }))).json()) as {
      items: { type: string; id: string }[];
    };
    expect(trash.items.some((i) => i.type === 'task' && i.id === old.id)).toBe(true);
    const restored = await call(
      restoreItem,
      apiRequest('POST', `/trash/task/${old.id}/restore`, { cookie }),
      {
        itemType: 'task',
        itemId: old.id,
      },
    );
    expect(restored.status).toBe(204);
    expect(
      (
        await call(
          patchTask,
          apiRequest('PATCH', `/tasks/${randomUUID()}`, { cookie, body: { title: 'x' } }),
          { taskId: randomUUID() },
        )
      ).status,
    ).toBe(404);
  });

  it('US-034 TC-113 Today shows tasks due today, overdue tasks and reminders, ordered by time', async () => {
    // Now: 12:00 Riyadh on 21 Nov.
    await post(createTask, '/tasks', { title: 'Evening task', dueAt: T('2026-11-21T16:00:00Z') });
    await post(createTask, '/tasks', { title: 'Afternoon task', dueAt: T('2026-11-21T11:30:00Z') });
    await post(createTask, '/tasks', { title: 'Yesterday task', dueAt: T('2026-11-20T08:00:00Z') });
    await post(createTask, '/tasks', { title: 'Tomorrow task', dueAt: T('2026-11-22T08:00:00Z') });
    await newReminder({ text: 'Call at 3', dueAt: T('2026-11-21T12:00:00Z') });
    const res = await call(agenda, apiRequest('GET', '/agenda/today', { cookie }));
    const body = (await res.json()) as {
      date: string;
      timeZone: string;
      items: { title: string; overdue: boolean; kind: string }[];
    };
    expect(contractErrors('Agenda', body)).toEqual([]);
    expect(body.date).toBe(T('2026-11-21T09:00:00Z').slice(0, 10));
    expect(body.items.map((i) => i.title)).toEqual([
      'Yesterday task',
      'Afternoon task',
      'Call at 3',
      'Evening task',
    ]);
    expect(body.items[0]).toMatchObject({ overdue: true, kind: 'task' });
    expect(body.items[2]).toMatchObject({ kind: 'reminder' });
  });
});

describe('US-032 notes (API-079..082; RULE-064)', () => {
  it('US-032 TC-104 search notes for "invoice" and delete the result: Trash for 30 days', async () => {
    const a = await post(createNote, '/notes', { body: 'call supplier about invoice 552' });
    expect(a.status).toBe(201);
    const note = (await a.json()) as { id: string; createdVia: string };
    expect(contractErrors('Note', note)).toEqual([]);
    expect(note.createdVia).toBe('web');
    await post(createNote, '/notes', { body: 'ملاحظة: اجتماع الميزانية يوم الأحد', createdVia: 'voice' });
    const found = (await (
      await call(listNotes, apiRequest('GET', '/notes?q=invoice', { cookie }))
    ).json()) as {
      items: { id: string }[];
    };
    expect(found.items.map((n) => n.id)).toEqual([note.id]);
    const arabic = (await (
      await call(listNotes, apiRequest('GET', `/notes?q=${encodeURIComponent('الميزانية')}`, { cookie }))
    ).json()) as {
      items: { createdVia: string }[];
    };
    expect(arabic.items).toEqual([expect.objectContaining({ createdVia: 'voice' })]);
    const edited = await call(
      patchNote,
      apiRequest('PATCH', `/notes/${note.id}`, { cookie, body: { body: 'call supplier about invoice 553' } }),
      { noteId: note.id },
    );
    expect(((await edited.json()) as { body: string }).body).toMatch(/553/);
    expect(
      (await call(trashNote, apiRequest('DELETE', `/notes/${note.id}`, { cookie }), { noteId: note.id }))
        .status,
    ).toBe(204);
    const after = (await (
      await call(listNotes, apiRequest('GET', '/notes?q=invoice', { cookie }))
    ).json()) as {
      items: unknown[];
    };
    expect(after.items).toHaveLength(0);
    const trash = (await (await call(listTrash, apiRequest('GET', '/trash', { cookie }))).json()) as {
      items: { type: string; id: string; trashedAt: string; purgeAt: string }[];
    };
    const item = trash.items.find((i) => i.id === note.id);
    expect(item?.type).toBe('note');
    expect(new Date(item!.purgeAt).getTime() - new Date(item!.trashedAt).getTime()).toBe(30 * 24 * HOUR);
    // After 30 days the note is gone for good.
    app.clock.advance(30 * 24 * HOUR + MINUTE);
    cookie = await signInOwner(app);
    const gone = await call(restoreItem, apiRequest('POST', `/trash/note/${note.id}/restore`, { cookie }), {
      itemType: 'note',
      itemId: note.id,
    });
    expect(gone.status).toBe(410);
    expect(await app.db.query(`select 1 from public.note where id = $1`, [note.id])).toHaveLength(0);
    expect((await post(createNote, '/notes', { body: '   ' })).status).toBe(400);
  });
});

describe('US-146 RULE-148 an account without the Coordinator', () => {
  afterEach(async () => setCoordinator(app, true));

  it('TC-523 EC-287 the agenda, notes, tasks and reminders are refused and nothing is written', async () => {
    const id = randomUUID();
    const req = (method: string, path: string, body?: unknown) =>
      apiRequest(method, path, { cookie, body, headers: { 'idempotency-key': randomUUID() } });
    await setCoordinator(app, false);
    const answers = await Promise.all([
      call(agenda, req('GET', '/agenda/today')),
      call(listNotes, req('GET', '/notes')),
      call(createNote, req('POST', '/notes', { body: 'x' })),
      call(patchNote, req('PATCH', `/notes/${id}`, { body: 'x' }), { noteId: id }),
      call(trashNote, req('DELETE', `/notes/${id}`), { noteId: id }),
      call(listTasks, req('GET', '/tasks')),
      call(createTask, req('POST', '/tasks', { title: 'x' })),
      call(patchTask, req('PATCH', `/tasks/${id}`, { title: 'x' }), { taskId: id }),
      call(trashTask, req('DELETE', `/tasks/${id}`), { taskId: id }),
      call(listReminders, req('GET', '/reminders')),
      call(createReminder, req('POST', '/reminders', { text: 'x', dueAt: T('2026-11-22T11:00:00Z') })),
      call(parse, req('POST', '/reminders/parse', { text: 'remind me tomorrow at 9' })),
      call(patchReminder, req('PATCH', `/reminders/${id}`, { text: 'x' }), { reminderId: id }),
      call(cancel, req('DELETE', `/reminders/${id}`), { reminderId: id }),
      call(act, req('POST', `/reminders/${id}/actions`, { action: 'done' }), { reminderId: id }),
      call(momTasks, req('POST', `/meetings/${id}/mom/tasks`, { actionItemIndexes: [0] }), { meetingId: id }),
    ]);
    for (const res of answers) {
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: 'COORDINATOR_NOT_AVAILABLE', rule: 'RULE-148' });
    }
    expect(app.models.calls).toHaveLength(0);
    for (const table of ['note', 'task', 'reminder'])
      expect(await app.db.query(`select 1 from public.${table}`)).toHaveLength(0);
  });

  it('TC-524 EC-288 it is lost and chosen again: data is kept, a reminder due in between is not sent', async () => {
    await newReminder({ text: 'pay rent', dueAt: T('2026-11-22T11:00:00Z'), advanceNotices: [15] });
    await newReminder({ text: 'board call', dueAt: T('2026-11-22T15:00:00Z') });
    await post(createNote, '/notes', { body: 'keep me' });
    await post(createTask, '/tasks', { title: 'Late', dueAt: T('2026-11-21T10:00:00Z') });
    await setCoordinator(app, false);
    await tickAt(T('2026-11-22T10:45:05Z'));
    await tickAt(T('2026-11-22T11:00:05Z'));
    expect(await reminderTitles()).toEqual([]);
    // The daily report has no part from the Coordinator.
    expect(Object.values(await app.container.coordinator.reportItems(app.owner.accountId)).flat()).toEqual(
      [],
    );

    await setCoordinator(app, true);
    const notes = await call(listNotes, apiRequest('GET', '/notes', { cookie }));
    expect(((await notes.json()) as { items: { body: string }[] }).items.map((n) => n.body)).toEqual([
      'keep me',
    ]);
    await tickAt(T('2026-11-22T12:00:10Z')); // no second try of the one that was missed
    expect(await reminderTitles()).toEqual([]);
    await tickAt(T('2026-11-22T15:00:05Z'));
    expect(await reminderTitles()).toEqual(['Reminder: board call']);
  });
});
