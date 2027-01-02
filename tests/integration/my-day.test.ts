import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as confirmRoute } from '@/app/api/v1/app-actions/[actionId]/confirm/route';
import { PATCH as editRoute } from '@/app/api/v1/app-actions/[actionId]/route';
import { POST as retryRoute } from '@/app/api/v1/agenda/calendar/route';
import { POST as eventRoute } from '@/app/api/v1/agenda/event/route';
import { POST as lookRoute } from '@/app/api/v1/agenda/look/route';
import { POST as actRoute } from '@/app/api/v1/reminders/[reminderId]/actions/route';
import { DELETE as cancelRoute, PATCH as patchReminder } from '@/app/api/v1/reminders/[reminderId]/route';
import { POST as parseRoute } from '@/app/api/v1/reminders/parse/route';
import { POST as createReminder } from '@/app/api/v1/reminders/route';
import { DELETE as trashTask, PATCH as patchTask } from '@/app/api/v1/tasks/[taskId]/route';
import { POST as createTask } from '@/app/api/v1/tasks/route';
import { storeSecret } from '@/lib/crypto/secrets';
import { createKeyring } from '@/lib/crypto/envelope';
import { withAccountContext } from '@/lib/db/context';
import { addDays, type DayData, type DayEntry } from '@/lib/my-day';
import type { AppAction } from '@/modules/apps';
import type { DayQuery } from '@/modules/coordinator';

import { APPS_ENV, calendars, type FakeProvider } from '../support/fake-calendars';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { seedMember, seedOrganization } from './support/db';
import { json, resetSlice7 } from './support/slice7';

/**
 * CR-043 (US-183, US-185; RULE-189, RULE-190; ADR-052): My day and its events in Outlook and Google, through the real routes, jobs and
 * row rules, against the test doubles of both providers.
 */
let app: TestApp;
let cookie: string;
let today: string;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

beforeAll(async () => {
  app = await createTestApp({ ...APPS_ENV, SESSION_IDLE_MINUTES: '200000', SESSION_MAX_HOURS: '200000' });
});
afterAll(async () => app.close());

beforeEach(async () => {
  await resetSlice7(app);
  for (const table of [
    'public.app_connection',
    'public.reminder',
    'public.task',
    'public.notification',
    'ops.job',
    'ops.idempotency_key',
  ])
    await app.db.query(`delete from ${table}`);
  await app.db.query(`update platform.setting set apps_open = '{microsoft_calendar,google_calendar}'`);
  await app.db.query(
    `update platform.plan set app_files_calendars = true where not (kind = 'trial' and account_type = 'organization')`,
  );
  await app.db.query(`update public.owner_settings set time_zone = 'Asia/Riyadh'`);
  calendars.microsoft.reset();
  calendars.google.reset();
  app.models.reset();
  // 12:00 in Riyadh.
  const now = app.clock.now().getTime();
  app.clock.advance(((9 * HOUR - (now % DAY) + DAY) % DAY) + DAY);
  today = app.clock.now().toISOString().slice(0, 10);
  cookie = await signInOwner(app);
});

const send = (method: string, path: string, body?: unknown) =>
  apiRequest(method, path, { cookie, body, headers: { 'idempotency-key': randomUUID() } });
async function connect(provider: FakeProvider): Promise<string> {
  const secret = await storeSecret(
    app.db,
    createKeyring(Buffer.alloc(32, 7).toString('base64'), 1),
    app.owner.accountId,
    'refresh-first',
  );
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.app_connection (account_id, owner_user_id, provider, external_id, address, parts, agent_ids, secret_id, consent_version, consent_at)
     values ($1, $2, $3, $3, $4, '{calendar}', '{}', $5, '1', now()) returning id`,
    [app.owner.accountId, app.owner.userId, provider, `person@${provider}.test`, secret],
  );
  return row!.id;
}
/** A local time of the person (Riyadh, UTC+3). */
const at = (date: string, time: string) => new Date(`${date}T${time}:00+03:00`).toISOString();
const utc = (date: string, time: string) => at(date, time).slice(0, 19);
const day = (over: Partial<DayQuery> = {}): Promise<DayData> =>
  withAccountContext({ ...app.owner, actor: 'member' }, () =>
    app.container.coordinator.day(app.owner.accountId, {
      from: today,
      to: addDays(today, 6),
      done: false,
      list: true,
      all: false,
      ...over,
    }),
  );
const titles = (items: DayEntry[] | undefined) => items?.map((e) => e.title);
async function add(kind: 'task' | 'reminder', body: Record<string, unknown>): Promise<string> {
  const res = await call(kind === 'task' ? createTask : createReminder, send('POST', `/${kind}s`, body));
  expect(res.status).toBe(201);
  const made = await json<{ id: string }>(res);
  expect(contractErrors(kind === 'task' ? 'Task' : 'Reminder', made)).toEqual([]);
  return made.id;
}
const patch = (kind: 'task' | 'reminder', id: string, body: unknown) =>
  kind === 'task'
    ? call(patchTask, send('PATCH', `/tasks/${id}`, body), { taskId: id })
    : call(patchReminder, send('PATCH', `/reminders/${id}`, body), { reminderId: id });
const act = (id: string, action: string) =>
  call(actRoute, send('POST', `/reminders/${id}/actions`, { action }), { reminderId: id });
const remove = (kind: 'task' | 'reminder', id: string) =>
  kind === 'task'
    ? call(trashTask, send('DELETE', `/tasks/${id}`), { taskId: id })
    : call(cancelRoute, send('DELETE', `/reminders/${id}`), { reminderId: id });
const notices = () =>
  app.db.query<{ title: string; link: string }>(
    `select title, link from public.notification order by created_at`,
  );
const links = () =>
  app.db.query<{ state: string; event_id: string | null }>(
    `select state, event_id from public.calendar_link`,
  );

describe('US-183 My day (RULE-189)', () => {
  it('TC-591 the list: every entry stands in one part, with its origin; done ones only on request', async () => {
    const threadId = randomUUID();
    const messageId = randomUUID();
    await app.db.query(`insert into public.thread (id, account_id, owner_user_id) values ($1, $2, $3)`, [
      threadId,
      app.owner.accountId,
      app.owner.userId,
    ]);
    await app.db.query(
      `insert into public.message (id, account_id, owner_user_id, thread_id, author_type, content, status) values ($1, $2, $3, $4, 'owner', 'x', 'complete')`,
      [messageId, app.owner.accountId, app.owner.userId, threadId],
    );
    await add('task', { title: 'Late', dueAt: at(today, '09:00') });
    await add('task', { title: 'Evening', dueAt: at(today, '18:00') });
    const chat = await add('reminder', {
      text: 'Call',
      dueAt: at(today, '15:00'),
      sourceMessageId: messageId,
    });
    await add('reminder', { text: 'Tomorrow', dueAt: at(addDays(today, 1), '08:00') });
    await add('task', { title: 'In a month', dueAt: at(addDays(today, 30), '08:00') });
    await add('task', { title: 'Some day', details: 'With a longer text' });
    const done = await add('task', { title: 'Finished' });
    expect((await patch('task', done, { status: 'done' })).status).toBe(200);

    const list = await day();
    expect(list).toMatchObject({ today, timeZone: 'Asia/Riyadh', calendars: [], lookedAt: null, todo: [] });
    expect(titles(list.late?.items)).toEqual(['Late']);
    expect(titles(list.items)).toEqual(['Call', 'Evening', 'Tomorrow']);
    expect(titles(list.later?.items)).toEqual(['In a month']);
    expect(titles(list.undated?.items)).toEqual(['Some day']);
    expect(list.items.find((e) => e.id === chat)?.origin).toEqual({ via: 'chat', threadId, meetingId: null });
    expect(titles((await day({ done: true })).undated?.items)).toEqual(
      expect.arrayContaining(['Some day', 'Finished']),
    );
    // The origin has no link once the conversation is in the Trash.
    await app.db.query(`update public.thread set trashed_at = now() where id = $1`, [threadId]);
    expect((await day()).items.find((e) => e.id === chat)?.origin).toMatchObject({ threadId: null });
    // A calendar view has the late one on its own day.
    const one = await day({ to: today, list: false });
    expect(titles(one.items)).toEqual(['Late', 'Call', 'Evening']);
    expect(one.late).toBeNull();
  });

  it('EC-380 a part with more than 100 entries says so and gives them all on request', async () => {
    await app.db.query(
      `insert into public.task (account_id, owner_user_id, title) select $1, $2, 'T' || n from generate_series(1, 130) n`,
      [app.owner.accountId, app.owner.userId],
    );
    const some = await day();
    expect([some.undated?.items.length, some.undated?.more]).toEqual([100, true]);
    const all = await day({ all: true });
    expect([all.undated?.items.length, all.undated?.more]).toEqual([130, false]);
  });

  it('EC-379 the box: a time makes a reminder, no time or "Task:" a task, without an AI connection too', async () => {
    const read = async (text: string) => {
      const res = await call(parseRoute, send('POST', '/reminders/parse', { text, entry: true }));
      expect(res.status).toBe(200);
      const body = await json<Record<string, unknown>>(res);
      expect(contractErrors('ParseReminderResponse', body)).toEqual([]);
      return body;
    };
    expect(await read('call the bank tomorrow at 9 am')).toMatchObject({
      kind: 'reminder',
      text: 'call the bank',
      dueAt: at(addDays(today, 1), '09:00'),
    });
    expect(await read('buy paper')).toMatchObject({
      kind: 'task',
      text: 'buy paper',
      dueAt: null,
      ambiguous: false,
    });
    expect(await read('Note: call the bank tomorrow at 9 am')).toMatchObject({
      kind: 'task',
      dueAt: at(addDays(today, 1), '09:00'),
    });
    expect(await read('مهمة: تجهيز الملف')).toMatchObject({ kind: 'task', text: 'تجهيز الملف', dueAt: null });
    expect(app.models.calls).toHaveLength(0);
  });

  it('Undo: a cancelled or finished reminder is open again and rings; a late one does not ring', async () => {
    const id = await add('reminder', { text: 'Ring', dueAt: at(today, '12:30') });
    await remove('reminder', id);
    expect((await day()).items).toEqual([]);
    expect(await json(await act(id, 'reopen'))).toMatchObject({ status: 'scheduled' });
    expect((await act(id, 'reopen')).status).toBe(409);
    app.clock.advance(31 * MINUTE);
    await app.tick();
    expect(await notices()).toEqual([{ title: 'Reminder: Ring', link: `/my-day?date=${today}` }]);
    expect((await act(id, 'done')).status).toBe(200);
    app.clock.advance(HOUR);
    expect(await json(await act(id, 'reopen'))).toMatchObject({ status: 'delivered' });
    app.clock.advance(2 * HOUR);
    await app.tick();
    expect(await notices()).toHaveLength(1);
  });

  it('a colleague sees none of it (RULE-122)', async () => {
    const team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
    const sara = await seedMember(app.pg, team, 'sara@example.test');
    const own = { accountId: team, userId: app.owner.userId, actor: 'member' as const };
    await withAccountContext(own, () =>
      app.container.coordinator.createTask(team, {
        title: 'Mine',
        priority: 'medium',
        status: 'todo',
      }),
    );
    const see = (userId: string) =>
      withAccountContext({ ...own, userId }, () =>
        app.container.coordinator.day(team, {
          from: today,
          to: today,
          done: true,
          list: true,
          all: false,
        }),
      );
    expect(titles((await see(app.owner.userId)).undated?.items)).toEqual(['Mine']);
    expect((await see(sara)).undated?.items).toEqual([]);
  });
});

describe.each(['microsoft', 'google'] as const)('US-185 both ways with %s (RULE-190)', (provider) => {
  const calendar = calendars[provider];
  let connectionId: string;
  beforeEach(async () => {
    connectionId = await connect(provider);
  });
  const look = async () => {
    app.clock.advance(2 * MINUTE);
    const res = await call(lookRoute, send('POST', '/agenda/look'));
    expect(res.status).toBe(200);
    return json<{ lookedAt: string | null }>(res);
  };
  /** The person changes the event in Outlook or Google. */
  const there = (over: Partial<(typeof calendar.events)[number]>) => {
    const event = calendar.events[0]!;
    Object.assign(event, over, { version: (event.version ?? 1) + 1 });
  };

  it('TC-592 without the tick nothing reaches the calendar; with it every change here follows', async () => {
    const plain = await add('task', { title: 'Only here', dueAt: at(today, '15:30') });
    await patch('task', plain, { title: 'Still only here' });
    expect(calendar.calls).toEqual([]);

    const id = await add('reminder', {
      text: 'Dentist',
      dueAt: at(today, '15:00'),
      calendarConnectionId: connectionId,
    });
    expect(calendar.events).toEqual([
      expect.objectContaining({
        title: 'Dentist',
        start: utc(today, '15:00'),
        end: utc(today, '15:15'),
      }),
    ]);
    // The entry is shown once, not also as an event.
    const list = await day();
    expect(titles(list.items)).toEqual(['Dentist', 'Still only here']);
    expect(list.items[0]?.calendar).toMatchObject({ connectionId, provider, state: 'ok' });

    await patch('reminder', id, { text: 'Dentist, bring the card', dueAt: at(today, '16:00') });
    expect(calendar.events).toEqual([
      expect.objectContaining({
        title: 'Dentist, bring the card',
        start: utc(today, '16:00'),
        end: utc(today, '16:15'),
      }),
    ]);
    await act(id, 'done');
    expect(calendar.events[0]?.title).toBe('✓ Dentist, bring the card');
    await act(id, 'reopen');
    expect(calendar.events[0]?.title).toBe('Dentist, bring the card');
    await remove('reminder', id);
    expect(calendar.events).toEqual([]);
    expect(await links()).toEqual([]);

    // The tick can be set later, and taken away again; the entry stays.
    await patch('task', plain, { calendarConnectionId: connectionId });
    expect(titles((await day()).items)).toEqual(['Still only here']);
    expect(calendar.events).toHaveLength(1);
    await patch('task', plain, { calendarConnectionId: null });
    expect(calendar.events).toEqual([]);
    expect((await day()).items[0]?.calendar).toBeNull();
    // A task without a date cannot be in a calendar.
    expect((await patch('task', plain, { dueAt: null, calendarConnectionId: connectionId })).status).toBe(
      400,
    );
  });

  it('TC-592 a change in the calendar changes the entry, with a notice, and nothing goes back and forth', async () => {
    const id = await add('reminder', {
      text: 'Dentist',
      dueAt: at(today, '15:00'),
      calendarConnectionId: connectionId,
    });
    there({ title: 'Dentist downtown', start: utc(today, '12:30'), end: utc(today, '12:45') });
    const made = calendar.changes.length;
    expect((await look()).lookedAt).toBe(app.clock.now().toISOString());
    const [entry] = (await day()).items;
    expect(entry).toMatchObject({
      id,
      title: 'Dentist downtown',
      at: at(today, '12:30'),
      calendar: { state: 'ok' },
    });
    const [notice] = await notices();
    expect(notice?.title).toMatch(/^Moved in (Outlook|Google): Dentist downtown$/);
    expect(notice?.link).toBe(`/my-day?date=${today}`);
    await look();
    expect(calendar.changes).toHaveLength(made);
    expect(await notices()).toHaveLength(1);
    // It rings at the new time.
    app.clock.advance(30 * MINUTE);
    await app.tick();
    expect((await notices()).map((n) => n.title)).toContain('Reminder: Dentist downtown');
  });

  it('EC-382 deleted there: the entry goes with a notice and can come back, only here', async () => {
    const id = await add('task', {
      title: 'Report',
      dueAt: at(today, '15:00'),
      calendarConnectionId: connectionId,
    });
    calendar.events = [];
    await look();
    expect((await day()).items).toEqual([]);
    const [notice] = await notices();
    expect(notice).toMatchObject({ link: `/my-day?restore=task:${id}` });
    await withAccountContext({ ...app.owner, actor: 'member' }, () =>
      app.container.coordinator.restoreTask(app.owner.accountId, id),
    );
    expect((await day()).items[0]).toMatchObject({ id, calendar: null });
    await look();
    expect(calendar.events).toEqual([]);
  });

  it('EC-387 both changed: the later change wins', async () => {
    const id = await add('task', {
      title: 'Report',
      dueAt: at(today, '15:00'),
      calendarConnectionId: connectionId,
    });
    const change = async (theirs: number) => {
      // Our change does not reach the calendar.
      calendar.script = [503];
      await patch('task', id, { title: `Ours ${theirs}` });
      expect((await links())[0]?.state).toBe('pending');
      there({
        title: `Theirs ${theirs}`,
        changedAt: new Date(app.clock.now().getTime() + theirs * MINUTE).toISOString(),
      });
      calendar.script = [];
      await look();
      return [(await day()).items[0]?.title, calendar.events[0]?.title];
    };
    expect(await change(1)).toEqual(['Theirs 1', 'Theirs 1']);
    expect(await change(-1)).toEqual(['Ours -1', 'Ours -1']);
    expect(await links()).toEqual([expect.objectContaining({ state: 'ok' })]);
  });

  it('EC-381 the calendar does not answer: the entry is saved, the page says so, and the next look sends it once', async () => {
    calendar.script = [503];
    const id = await add('task', {
      title: 'Report',
      dueAt: at(today, '15:00'),
      calendarConnectionId: connectionId,
    });
    const list = await day();
    expect(list.items[0]?.calendar?.state).toBe('pending');
    expect(list.todo).toEqual([
      expect.objectContaining({ id, kind: 'task', action: 'save', state: 'pending' }),
    ]);
    await look();
    expect(calendar.events).toHaveLength(1);
    expect((await day()).todo).toEqual([]);
    // Made, but the answer was lost: it is found and not made twice.
    calendar.script = ['lost'];
    await add('task', { title: 'Second', dueAt: at(today, '17:00'), calendarConnectionId: connectionId });
    await look();
    expect(calendar.events.map((e) => e.title)).toEqual(['Report', 'Second']);
    expect((await links()).map((l) => l.state)).toEqual(['ok', 'ok']);
  });

  it('EC-388 a time in the past is late and does not ring; all day is 09:00; a repeated one keeps its first date', async () => {
    const id = await add('reminder', {
      text: 'Gym',
      dueAt: at(today, '15:00'),
      calendarConnectionId: connectionId,
    });
    there({ start: utc(today, '08:00'), end: utc(today, '08:15') });
    await look();
    await app.tick();
    expect((await day()).late?.items).toEqual([expect.objectContaining({ id, late: true })]);
    expect((await notices()).some((n) => n.title.startsWith('Reminder'))).toBe(false);
    const next = addDays(today, 2);
    there({ start: next, end: addDays(next, 1) });
    await look();
    expect((await day()).items[0]).toMatchObject({ id, at: at(next, '09:00') });
  });

  it('the job looks at its own times: after the set minutes, and just before the reminder rings', async () => {
    await add('reminder', { text: 'Gym', dueAt: at(today, '15:03'), calendarConnectionId: connectionId });
    const planned = await app.db.query<{ run_at: Date }>(
      `select run_at from ops.job where kind = 'calendar.look' and status = 'queued' order by run_at`,
    );
    expect(planned.map((j) => j.run_at.toISOString())).toEqual([
      at(today, provider === 'google' ? '12:30' : '12:05'),
      at(today, '14:58'),
    ]);
    there({ title: 'Gym with Omar' });
    app.clock.advance(31 * MINUTE);
    await app.tick();
    expect(titles((await day()).items)).toEqual(['Gym with Omar']);
    await app.db.query(`update platform.setting set look_minutes_${provider} = 60`);
    app.clock.advance(31 * MINUTE);
    await app.tick();
    const [next] = await app.db.query<{ run_at: Date }>(
      `select run_at from ops.job where kind = 'calendar.look' and status = 'queued' order by run_at limit 1`,
    );
    expect(next!.run_at.toISOString()).toBe(at(today, '14:00'));
    await app.db.query(`update platform.setting set look_minutes_${provider} = default`);
  });

  it('an event of the calendar is changed and deleted from My day, after Confirm only', async () => {
    calendar.events = [
      {
        id: 'ev-1',
        title: 'Budget',
        start: utc(today, '14:00'),
        end: utc(today, '15:00'),
        guests: ['sara@example.test'],
      },
    ];
    const [event] = (await day()).items;
    expect(event).toMatchObject({
      kind: 'event',
      title: 'Budget',
      date: today,
      event: { connectionId, eventId: 'ev-1', canChange: true },
    });
    const prepare = async (action: string) => {
      const res = await call(
        eventRoute,
        send('POST', '/agenda/event', { connectionId, eventId: 'ev-1', action }),
      );
      expect(res.status).toBe(201);
      const card = await json<AppAction>(res);
      expect(contractErrors('AppAction', card)).toEqual([]);
      return card;
    };
    const confirm = (card: AppAction) =>
      call(confirmRoute, send('POST', `/app-actions/${card.id}/confirm`, { version: card.version }), {
        actionId: card.id,
      });
    const card = await prepare('change');
    const edited = await call(
      editRoute,
      send('PATCH', `/app-actions/${card.id}`, { version: card.version, title: 'Budget 2028' }),
      { actionId: card.id },
    );
    expect(calendar.events[0]?.title).toBe('Budget');
    expect(await json(await confirm(await json<AppAction>(edited)))).toMatchObject({ state: 'done' });
    expect(calendar.events[0]?.title).toBe('Budget 2028');
    expect(await json(await confirm(await prepare('delete')))).toMatchObject({ state: 'done' });
    expect(calendar.events).toEqual([]);
  });

  it('DEF-061 the list shows events after the seventh day under Later, in order with the own entries', async () => {
    const event = (id: string, days: number) => ({
      id,
      title: id,
      start: utc(addDays(today, days), '10:00'),
      end: utc(addDays(today, days), '11:00'),
    });
    calendar.events.push(
      event('In the week', 6),
      event('Next week', 7),
      event('In five weeks', 35),
      event('Too far', 36),
    );
    await add('task', { title: 'Own task', dueAt: at(addDays(today, 20), '08:00') });
    const list = await day({ eventsTo: addDays(today, 35) });
    expect(titles(list.items)).toEqual(['In the week']);
    expect(titles(list.later?.items)).toEqual(['Next week', 'Own task', 'In five weeks']);
    expect(list.later?.more).toBe(false);
  });

  it('EC-305 a calendar that cannot be read hides nothing else; a disconnected one leaves the entries here', async () => {
    await add('task', { title: 'Report', dueAt: at(today, '15:00'), calendarConnectionId: connectionId });
    calendar.script = [500];
    const failing = await day();
    expect(titles(failing.items)).toEqual(['Report']);
    expect(failing.calendarFailed).toEqual([`person@${provider}.test`]);
    await app.db.query(`delete from public.app_connection`);
    expect((await day()).items[0]).toMatchObject({ title: 'Report', calendar: null });
    expect(await links()).toEqual([]);
  });
});

it('DEF-055 Google asks the person before an event is deleted: a card, then the entry is settled', async () => {
  const connectionId = await connect('google');
  const id = await add('task', {
    title: 'Report',
    dueAt: at(today, '15:00'),
    calendarConnectionId: connectionId,
  });
  calendars.google.asks = true;
  expect((await remove('task', id)).status).toBe(204);
  expect((await day()).todo).toEqual([expect.objectContaining({ id, action: 'remove', state: 'ask' })]);
  const retry = async () => {
    const res = await call(retryRoute, send('POST', '/agenda/calendar', { kind: 'task', id }));
    expect(res.status).toBe(200);
    return (await json<{ card: AppAction | null }>(res)).card;
  };
  const card = (await retry())!;
  expect(card).toMatchObject({ kind: 'event_cancel', state: 'open', messageId: null });
  const confirm = (version: number, answer?: string) =>
    call(confirmRoute, send('POST', `/app-actions/${card.id}/confirm`, { version, answer }), {
      actionId: card.id,
    });
  const asked = await json<AppAction>(await confirm(card.version));
  expect(asked.question?.options.map((o) => o.id)).toEqual(['ALLOW_ONCE', 'DENY_ONCE']);
  expect(await json(await confirm(asked.version, 'ALLOW_ONCE'))).toMatchObject({ state: 'done' });
  expect(calendars.google.events).toEqual([]);
  expect(await retry()).toBeNull();
  expect((await day()).todo).toEqual([]);
});
