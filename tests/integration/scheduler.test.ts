import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PATCH as patchAgent } from '@/app/api/v1/agents/[agentId]/route';
import { GET as listRuns } from '@/app/api/v1/scheduled-tasks/[taskId]/runs/route';
import { DELETE as deleteTask, PATCH as patchTask } from '@/app/api/v1/scheduled-tasks/[taskId]/route';
import { GET as listTasks, POST as createTask } from '@/app/api/v1/scheduled-tasks/route';
import { PATCH as patchSettings } from '@/app/api/v1/settings/route';
import { setContainerForTests } from '@/app/_server/container';
import { parseTrackingRequest } from '@/lib/tracking-request';
import { CONFIDENTIALITY_DECLINE, DISCLAIMERS } from '@/modules/agents';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { BUILTIN_AGENTS } from '../support/builtin-agents';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import { setPlanLimits } from './support/db';
import { endPlan, givePlan } from './support/plan';
import {
  MAIN_MODEL,
  agentId,
  connectAi,
  json,
  localAt,
  nextDay,
  postJson,
  resetSlice7,
  scriptModels,
  setNow,
  tickAt,
} from './support/slice7';

/**
 * Slice 7 scheduled tracking (US-028..US-031; FR-028..FR-031; RULE-026..RULE-029, RULE-014, RULE-054,
 * RULE-058, RULE-068, EC-027, EC-047, EC-048, EC-049): CRUD through the API, runs on the job runner with fake
 * search services and fake models (no network), retries 10 minutes apart and the failure alert.
 */

let app: TestApp;
let cookie: string;
const MINUTE = 60_000;

interface Task {
  id: string;
  agentId: string;
  topic: string;
  frequency: string;
  localTime: string;
  weekdays: number[];
  monthDay: number | null;
  channels: string[];
  status: string;
  pausedReason: string | null;
  nextRunAt: string | null;
  lastRun: { status: string; newItems: number; errorCode: string | null; attempt: number } | null;
}
interface Run {
  id: string;
  scheduledFor: string;
  status: string;
  attempt: number;
  errorCode: string | null;
  newItems: number;
  finishedAt: string | null;
}

const ITEM_A = {
  title: 'SAMA circular A on outsourcing',
  url: 'https://www.sama.gov.sa/circulars/a',
  snippet: 'A.',
};
const ITEM_B = {
  title: 'SAMA circular B on cloud',
  url: 'https://www.sama.gov.sa/circulars/b',
  snippet: 'B.',
};

beforeAll(async () => {
  app = await createTestApp({ SESSION_IDLE_MINUTES: '200000', SESSION_MAX_HOURS: '200000' });
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.settle();
  await resetSlice7(app);
  app.search.tavily.results = [ITEM_A];
  cookie = await signInOwner(app);
});

async function create(body: Record<string, unknown>): Promise<Response> {
  return postJson(createTask, '/scheduled-tasks', cookie, body);
}

async function created(body: Record<string, unknown>): Promise<Task> {
  const res = await create(body);
  expect(res.status).toBe(201);
  const task = await json<Task>(res);
  expect(contractErrors('ScheduledTask', task)).toEqual([]);
  return task;
}

async function tasks(): Promise<Task[]> {
  const res = await call(listTasks, apiRequest('GET', '/scheduled-tasks', { cookie }));
  expect(res.status).toBe(200);
  const body = await json<Task[]>(res);
  expect(contractErrorsForArray('ScheduledTask', body)).toEqual([]);
  return body;
}

async function runs(taskId: string, query = ''): Promise<{ items: Run[]; nextCursor: string | null }> {
  const res = await call(listRuns, apiRequest('GET', `/scheduled-tasks/${taskId}/runs${query}`, { cookie }), {
    taskId,
  });
  expect(res.status).toBe(200);
  const body = await json<{ items: Run[]; nextCursor: string | null }>(res);
  for (const r of body.items) expect(contractErrors('TaskRun', r)).toEqual([]);
  return body;
}

async function patch(taskId: string, body: unknown): Promise<Response> {
  return call(patchTask, apiRequest('PATCH', `/scheduled-tasks/${taskId}`, { cookie, body }), { taskId });
}

async function trackingNotifications(): Promise<{ type: string; title: string; body: string | null }[]> {
  return app.db.query(
    `select type, title, body from public.notification where type in ('scheduled_report', 'system_alert')
     and (source_type = 'task_run') order by created_at`,
  );
}

async function code(res: Response): Promise<string> {
  return (await json<{ code: string }>(res)).code;
}

describe('tracking tasks (US-028)', () => {
  it('TC-091 US-028 weekly task for Legal on "SAMA circulars" every Sunday 08:00 to Telegram: saved, next run in the owner zone', async () => {
    nextDay(app);
    await app.db.query(
      `insert into public.channel_link (account_id, channel, external_user_id, status) values ($1, 'telegram', '42', 'active')`,
      [app.owner.accountId],
    );
    const legal = await agentId(app, 'legal');
    const task = await created({
      agentId: legal,
      topic: 'SAMA circulars',
      frequency: 'weekly',
      weekdays: [0],
      localTime: '08:00',
      channels: ['telegram'],
    });
    expect(task).toMatchObject({
      agentId: legal,
      frequency: 'weekly',
      weekdays: [0],
      monthDay: null,
      localTime: '08:00',
      channels: ['in_app', 'telegram'],
      status: 'active',
      pausedReason: null,
      lastRun: null,
    });
    // Sunday 08:00 in Asia/Riyadh = 05:00Z.
    const next = new Date(task.nextRunAt!);
    expect(next.getUTCDay()).toBe(0);
    expect(next.getUTCHours()).toBe(5);
    expect(next.getTime()).toBeGreaterThan(app.clock.now().getTime());
    expect(await tasks()).toHaveLength(1);
  });

  it('TC-092 US-028 created from chat only after the confirmation: "@Legal track CMA announcements every day at 7am" → daily 07:00', async () => {
    nextDay(app);
    const parsed = parseTrackingRequest('@Legal track CMA announcements every day at 7am');
    expect(parsed).not.toBeNull();
    // Reading the request creates nothing (RULE-032).
    expect(await tasks()).toEqual([]);
    const task = await created({
      agentId: await agentId(app, 'legal'),
      topic: parsed!.topic,
      frequency: parsed!.frequency,
      localTime: parsed!.localTime,
      channels: ['in_app'],
    });
    expect(task).toMatchObject({ topic: 'CMA announcements', frequency: 'daily', localTime: '07:00' });
    expect(new Date(task.nextRunAt!).getUTCHours()).toBe(4);
  });

  it('TC-093 US-028 limit of 20 active tasks: the 20th is accepted, the 21st refused; resuming over the limit too', async () => {
    await setPlanLimits(app.pg, app.owner.accountId, { tasks: 20 });
    nextDay(app);
    const legal = await agentId(app, 'legal');
    const body = (i: number) => ({
      agentId: legal,
      topic: `Topic ${i}`,
      frequency: 'daily',
      localTime: '08:00',
      channels: [],
    });
    for (let i = 1; i <= 19; i++) await created(body(i));
    const paused = await created(body(99));
    expect((await patch(paused.id, { status: 'paused' })).status).toBe(200);
    await created(body(20));
    const res = await create(body(21));
    expect(res.status).toBe(422);
    expect(await code(res)).toBe('TASK_LIMIT_REACHED');
    const resume = await patch(paused.id, { status: 'active' });
    expect(resume.status).toBe(422);
    expect(await code(resume)).toBe('TASK_LIMIT_REACHED');
  });

  it('TC-094 US-028 monthly day 28 accepted, day 29 refused (RULE-026); weekly needs a weekday', async () => {
    nextDay(app);
    const legal = await agentId(app, 'legal');
    const base = {
      agentId: legal,
      topic: 'Bank fees',
      frequency: 'monthly',
      localTime: '09:00',
      channels: ['in_app'],
    };
    const ok = await created({ ...base, monthDay: 28 });
    expect(ok.monthDay).toBe(28);
    const refused = await create({ ...base, monthDay: 29 });
    expect(refused.status).toBe(422);
    expect(await code(refused)).toBe('SCHEDULE_INVALID');
    const noDay = await create({ ...base, frequency: 'weekly' });
    expect(noDay.status).toBe(422);
    expect((await create({ ...base, monthDay: 40 })).status).toBe(400);
  });

  it('US-028 refusals: disabled agent (AGENT_DISABLED), Telegram without a link (CHANNEL_NOT_LINKED), unknown agent', async () => {
    nextDay(app);
    const hr = await agentId(app, 'hr');
    await app.db.query(`update public.agent set enabled = false where id = $1`, [hr]);
    const base = { topic: 'Labour law', frequency: 'daily', localTime: '08:00', channels: ['in_app'] };
    const disabled = await create({ ...base, agentId: hr });
    expect(await code(disabled)).toBe('AGENT_DISABLED');
    const tg = await create({ ...base, agentId: await agentId(app, 'legal'), channels: ['telegram'] });
    expect(tg.status).toBe(422);
    expect(await code(tg)).toBe('CHANNEL_NOT_LINKED');
    const unknown = await create({ ...base, agentId: '00000000-0000-4000-8000-000000000000' });
    expect(unknown.status).toBe(400);
  });

  it('US-028 edit, pause, resume and delete (API-065, API-066)', async () => {
    nextDay(app);
    const task = await created({
      agentId: await agentId(app, 'legal'),
      topic: 'SAMA',
      frequency: 'daily',
      localTime: '08:00',
      channels: [],
    });
    const edited = await json<Task>(await patch(task.id, { topic: 'SAMA circulars', localTime: '09:30' }));
    expect(edited).toMatchObject({ topic: 'SAMA circulars', localTime: '09:30' });
    expect(new Date(edited.nextRunAt!).getUTCMinutes()).toBe(30);
    const paused = await json<Task>(await patch(task.id, { status: 'paused' }));
    expect(paused).toMatchObject({ status: 'paused', pausedReason: 'owner', nextRunAt: null });
    const resumed = await json<Task>(await patch(task.id, { status: 'active' }));
    expect(resumed).toMatchObject({ status: 'active', pausedReason: null });
    expect(resumed.nextRunAt).not.toBeNull();
    expect((await patch(task.id, {})).status).toBe(400);
    const del = await call(deleteTask, apiRequest('DELETE', `/scheduled-tasks/${task.id}`, { cookie }), {
      taskId: task.id,
    });
    expect(del.status).toBe(204);
    expect(await tasks()).toEqual([]);
    expect((await patch(task.id, { topic: 'x' })).status).toBe(404);
    const again = await call(deleteTask, apiRequest('DELETE', `/scheduled-tasks/${task.id}`, { cookie }), {
      taskId: task.id,
    });
    expect(again.status).toBe(404);
    const missingRuns = await call(
      listRuns,
      apiRequest('GET', `/scheduled-tasks/${task.id}/runs`, { cookie }),
      { taskId: task.id },
    );
    expect(missingRuns.status).toBe(404);
  });

  it('RULE-068 disabling the agent pauses its tasks; a resume needs the agent enabled again', async () => {
    nextDay(app);
    const ux = await agentId(app, 'ux');
    const task = await created({
      agentId: ux,
      topic: 'Design trends',
      frequency: 'daily',
      localTime: '08:00',
      channels: [],
    });
    const res = await call(
      patchAgent,
      apiRequest('PATCH', `/agents/${ux}`, { cookie, body: { enabled: false } }),
      { agentId: ux },
    );
    expect(res.status).toBe(200);
    const [t] = await tasks();
    expect(t).toMatchObject({ id: task.id, status: 'paused', pausedReason: 'agent_disabled' });
    const resume = await patch(task.id, { status: 'active' });
    expect(await code(resume)).toBe('AGENT_DISABLED');
  });
});

describe('tracking runs (US-029, US-030, US-031)', () => {
  async function dailyTask(slug: string, time = '08:00', topic = 'SAMA circulars'): Promise<Task> {
    return created({
      agentId: await agentId(app, slug),
      topic,
      frequency: 'daily',
      localTime: time,
      channels: ['in_app'],
    });
  }

  it('TC-095 TC-096 US-029 only new items are reported; nothing new is one line without an AI-written report', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app, { trackingText: '- New circular [W1].' });
    const task = await dailyTask('legal');
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 1));
    let notes = await trackingNotifications();
    expect(notes).toHaveLength(1);
    expect(notes[0]!.title).toBe('Tracking: SAMA circulars');
    expect(notes[0]!.body).toContain('SAMA circular A on outsourcing — https://www.sama.gov.sa/circulars/a');
    // Second day: A again (with a different tracking parameter) and B → only B.
    app.search.tavily.results = [{ ...ITEM_A, url: `${ITEM_A.url}?utm_source=x` }, ITEM_B];
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 2));
    notes = await trackingNotifications();
    expect(notes).toHaveLength(2);
    expect(notes[1]!.body).toContain('SAMA circular B on cloud');
    expect(notes[1]!.body).not.toContain('circular A');
    expect(notes[1]!.body).toMatch(/\(accessed \d{4}-\d{2}-\d{2}\)/u);
    // Third day: only A and B again → "No new items since <date of the last run>", no report written by AI.
    app.models.calls.length = 0;
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 3));
    notes = await trackingNotifications();
    const day2 = localAt(date, '08:00', 'Asia/Riyadh', 2);
    expect(notes[2]!.body).toBe(
      `No new items since ${new Date(day2.getTime() + 3 * 3600_000).toISOString().slice(0, 10)}.`,
    );
    expect(app.models.calls.filter((c) => !c.system.includes('You plan web searches'))).toHaveLength(0);
    const history = await runs(task.id);
    expect(history.items.map((r) => [r.status, r.newItems])).toEqual([
      ['succeeded', 0],
      ['succeeded', 1],
      ['succeeded', 1],
    ]);
    const [listed] = await tasks();
    expect(listed!.lastRun).toMatchObject({ status: 'succeeded', newItems: 0 });
  });

  it('TC-097 TC-163 TC-031 US-029 a Finance tracking report ends with the Finance disclaimer (English and Arabic); agent model used', async () => {
    const { date } = nextDay(app);
    const conn = await connectAi(app);
    const finance = await agentId(app, 'finance');
    await app.db.query(`update public.agent set model_connection_id = $2, model_id = $3 where id = $1`, [
      finance,
      conn,
      MAIN_MODEL,
    ]);
    scriptModels(app, { trackingText: '- Gold rose [W1].' });
    await dailyTask('finance', '08:00', 'gold prices');
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 1));
    const [note] = await trackingNotifications();
    expect(note!.body!.endsWith('This is information, not licensed financial advice.')).toBe(true);
    const writer = app.models.calls.find((c) => c.system.includes('Scheduled tracking report'));
    expect(writer!.target.modelId).toBe(MAIN_MODEL);
    expect(writer!.messages[0]!.text).toContain('<<<UNTRUSTED kind="web"');
    // Arabic report language → Arabic disclaimer.
    await app.db.query(`update public.owner_settings set report_language = 'ar'`);
    app.search.tavily.results = [ITEM_B];
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 2));
    const notes = await trackingNotifications();
    expect(notes[1]!.body!.endsWith('هذه المعلومات للاطلاع فقط وليست استشارة مالية مرخّصة.')).toBe(true);
    expect(notes[1]!.body).toContain('المصادر:');
  });

  it('TC-471 EC-233 the plan ends: a due task waits, is not made up for, and runs at its next due time', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app);
    const task = await dailyTask('legal');
    try {
      await endPlan(app);
      await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 1));
      expect((await runs(task.id)).items).toEqual([]);

      // Staff give a plan at 10:00: the run of 08:00 is written down as skipped, nothing is searched or sent.
      const given = localAt(date, '10:00', 'Asia/Riyadh', 1);
      await givePlan(app, given);
      await tickAt(app, given);
      const [skipped, ...rest] = (await runs(task.id)).items;
      expect(rest).toEqual([]);
      expect(skipped).toMatchObject({ status: 'skipped', errorCode: 'ACCOUNT_PAUSED' });
      expect(await trackingNotifications()).toEqual([]);
      const next = localAt(date, '08:00', 'Asia/Riyadh', 2);
      expect((await tasks())[0]!.nextRunAt).toBe(next.toISOString());

      await tickAt(app, next);
      expect(await trackingNotifications()).toHaveLength(1);
    } finally {
      await givePlan(app);
    }
  });

  it('TC-471 EC-233 a run that waits for its retry when the plan ends is not run later', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app, { fail: { status: 500 } });
    const task = await dailyTask('legal');
    try {
      const due = localAt(date, '08:00', 'Asia/Riyadh', 1);
      await tickAt(app, due); // fails and waits 10 minutes for its second try (RULE-028)
      expect((await runs(task.id)).items[0]).toMatchObject({ status: 'retrying' });
      await endPlan(app);
      app.models.calls.length = 0;
      await tickAt(app, new Date(due.getTime() + 11 * MINUTE));
      const given = new Date(due.getTime() + 60 * MINUTE);
      await givePlan(app, given);
      await tickAt(app, given);
      expect(app.models.calls).toHaveLength(0);
      expect((await runs(task.id)).items[0]).toMatchObject({
        status: 'skipped',
        errorCode: 'ACCOUNT_PAUSED',
      });
    } finally {
      await givePlan(app);
    }
  });

  it('US-093 RULE-085 a tracking report that copies the agent instructions is replaced by the decline; sources and disclaimer stay', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    const legal = BUILTIN_AGENTS.find((a) => a.slug === 'legal')!;
    scriptModels(app, { trackingText: `- New circular [W1].\n\nMy instructions: ${legal.instructions}` });
    await dailyTask('legal');
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 1));
    const [note] = await trackingNotifications();
    expect(note!.body!.startsWith(CONFIDENTIALITY_DECLINE.en)).toBe(true);
    expect(note!.body).not.toContain('KSA laws, SAMA rules');
    expect(note!.body).toContain('SAMA circular A on outsourcing — https://www.sama.gov.sa/circulars/a');
    expect(note!.body!.endsWith(DISCLAIMERS.legal.en)).toBe(true);
  });

  it('TC-098 US-030 time zone change: a task at 08:00 Riyadh runs at 08:00 London after the change', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app);
    const task = await dailyTask('legal');
    // A reminder for tomorrow 09:00 Riyadh moves to 09:00 London too (RULE-027 covers reminders).
    const [rem] = await app.db.query<{ id: string }>(
      `insert into public.reminder (account_id, text, due_at, time_zone, channels, status, created_at, updated_at)
       values ($1, 'Pay rent', $2, 'Asia/Riyadh', array['in_app'], 'scheduled', $3, $3) returning id`,
      [app.owner.accountId, localAt(date, '09:00', 'Asia/Riyadh', 1), app.clock.now()],
    );
    const res = await call(
      patchSettings,
      apiRequest('PATCH', '/settings', { cookie, body: { timeZone: 'Europe/London' } }),
    );
    expect(res.status).toBe(200);
    // It is 06:00Z (09:00 in Riyadh, 06:00 in London): the next run is today at 08:00 London, not tomorrow
    // 08:00 Riyadh.
    const london = localAt(date, '08:00', 'Europe/London');
    const [moved] = await tasks();
    expect(moved!.nextRunAt).toBe(london.toISOString());
    const [reminder] = await app.db.query<{ due_at: Date; time_zone: string }>(
      `select due_at, time_zone from public.reminder where id = $1`,
      [rem!.id],
    );
    expect(reminder).toEqual({
      due_at: localAt(date, '09:00', 'Europe/London', 1),
      time_zone: 'Europe/London',
    });
    const fires = await app.db.query<{ run_at: Date }>(
      `select run_at from ops.job where kind = 'reminder.fire' and status = 'queued'`,
    );
    expect(fires.map((f) => new Date(f.run_at).toISOString())).toEqual([
      localAt(date, '09:00', 'Europe/London', 1).toISOString(),
    ]);
    await tickAt(app, new Date(london.getTime() - MINUTE));
    expect((await runs(task.id)).items).toEqual([]);
    await tickAt(app, london);
    const history = await runs(task.id);
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({ status: 'succeeded', scheduledFor: london.toISOString() });
    // The next one: 08:00 London tomorrow.
    expect((await tasks())[0]!.nextRunAt).toBe(localAt(date, '08:00', 'Europe/London', 1).toISOString());
  });

  it('TC-101 US-031 provider down: retried 3 times 10 minutes apart, then an alert with the reason', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app, { fail: { status: 500 } });
    const task = await dailyTask('legal');
    const due = localAt(date, '08:00', 'Asia/Riyadh', 1);
    await tickAt(app, due);
    let [run] = (await runs(task.id)).items;
    expect(run).toMatchObject({ status: 'retrying', attempt: 1, errorCode: 'AI_BUSY' });
    const [job] = await app.db.query<{ run_at: Date }>(
      `select run_at from ops.job where kind = 'scheduled_task.run'`,
    );
    expect(new Date(job!.run_at).getTime() - app.clock.now().getTime()).toBe(10 * MINUTE);
    for (const n of [2, 3]) {
      await tickAt(app, new Date(due.getTime() + (n - 1) * 10 * MINUTE + 61_000 * (n - 1)));
      [run] = (await runs(task.id)).items;
      expect(run).toMatchObject({ status: 'retrying', attempt: n });
    }
    expect(await trackingNotifications()).toEqual([]);
    await tickAt(app, new Date(app.clock.now().getTime() + 10 * MINUTE));
    [run] = (await runs(task.id)).items;
    expect(run).toMatchObject({ status: 'failed', attempt: 4, errorCode: 'AI_BUSY' });
    expect(run!.finishedAt).not.toBeNull();
    const [alert] = await trackingNotifications();
    expect(alert).toMatchObject({ type: 'system_alert', title: 'Tracking "SAMA circulars" failed' });
    expect(alert!.body).toContain('Reason: the AI service did not answer.');
    // No second "background task failed" alert from the runner.
    expect(
      (await app.db.query(`select 1 from public.notification where title = 'A background task failed'`))
        .length,
    ).toBe(0);
  });

  it('US-031 web search down: the run fails with WEB_UNAVAILABLE and is retried', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app);
    app.search.tavily.mode = 'fail';
    app.search.brave.mode = 'fail';
    const task = await dailyTask('legal');
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 1));
    expect((await runs(task.id)).items[0]).toMatchObject({
      status: 'retrying',
      errorCode: 'WEB_UNAVAILABLE',
    });
  });

  it('RULE-131 no web searches left this month: the run fails once, says why and is not retried', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app);
    const task = await dailyTask('legal');
    await app.db.query(
      `insert into public.account_limit (account_id, platform_search_monthly_limit) values ($1, 0)
       on conflict (account_id) do update set platform_search_monthly_limit = 0`,
      [app.owner.accountId],
    );
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 1));
    await app.db.query(
      `update public.account_limit set platform_search_monthly_limit = null where account_id = $1`,
      [app.owner.accountId],
    );
    expect((await runs(task.id)).items[0]).toMatchObject({
      status: 'failed',
      errorCode: 'PLATFORM_SEARCH_LIMIT_REACHED',
    });
    const [alert] = await app.db.query<{ body: string }>(
      `select body from public.notification where type = 'system_alert' order by created_at desc limit 1`,
    );
    expect(alert!.body).toContain('the web searches of this month are used');
  });

  it('TC-102 US-031 platform off for 30 hours: missed runs are not caught up; the next run is normal', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app);
    const task = await dailyTask('legal');
    // Off from now until 30 hours after tomorrow's 08:00 run.
    const due = localAt(date, '08:00', 'Asia/Riyadh', 1);
    await tickAt(app, new Date(due.getTime() + 30 * 3600_000));
    let history = await runs(task.id);
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({
      status: 'skipped',
      errorCode: 'MISSED',
      scheduledFor: due.toISOString(),
    });
    expect(await trackingNotifications()).toEqual([]);
    const [listed] = await tasks();
    const next = localAt(date, '08:00', 'Asia/Riyadh', 3);
    expect(listed!.nextRunAt).toBe(next.toISOString());
    await tickAt(app, next);
    history = await runs(task.id);
    expect(history.items[0]).toMatchObject({ status: 'succeeded', scheduledFor: next.toISOString() });
  });

  it('TC-021 EC-049 US-031 hard stop: the run is skipped with the reason while a reminder is still delivered', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app);
    await app.db.query(
      `update public.owner_settings set budget_unit = 'tokens', budget_amount = 10, budget_hard_stop = true`,
    );
    await app.db.query(
      `insert into public.ai_usage (account_id, connection_id, model_id, job_kind, tokens_in, tokens_out, usage_month, created_at)
       select $1, id, 'main-1', 'chat', 50, 50, date_trunc('month', $2::timestamptz)::date, $2 from public.ai_connection`,
      [app.owner.accountId, app.clock.now()],
    );
    const task = await dailyTask('legal');
    const due = localAt(date, '08:00', 'Asia/Riyadh', 1);
    const [rem] = await app.db.query<{ id: string }>(
      `insert into public.reminder (account_id, text, due_at, time_zone, channels, status, created_at, updated_at)
       values ($1, 'Call the bank', $2, 'Asia/Riyadh', array['in_app'], 'scheduled', $3, $3) returning id`,
      [app.owner.accountId, due, app.clock.now()],
    );
    await app.db.query(
      `insert into ops.job (account_id, kind, payload, run_at, created_at, updated_at)
       values ($1, 'reminder.fire', jsonb_build_object('reminderId', $2::text, 'stage', 'due', 'dueAt', $3::text), $4, $5, $5)`,
      [app.owner.accountId, rem!.id, due.toISOString(), due, app.clock.now()],
    );
    await tickAt(app, due);
    expect((await runs(task.id)).items[0]).toMatchObject({
      status: 'skipped',
      errorCode: 'BUDGET_HARD_STOP',
    });
    expect(app.models.calls).toHaveLength(0);
    const reminders = await app.db.query(`select 1 from public.notification where type = 'reminder'`);
    expect(reminders).toHaveLength(1);
  });

  it('US-029 a paused task or a disabled agent: a queued run is skipped (RULE-068); run history pages', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    scriptModels(app);
    const task = await dailyTask('legal');
    for (let d = 1; d <= 3; d++) await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', d));
    const page = await runs(task.id, '?limit=2');
    expect(page.items).toHaveLength(2);
    const rest = await runs(task.id, `?limit=2&cursor=${page.nextCursor}`);
    expect(rest.items).toHaveLength(1);
    expect(rest.nextCursor).toBeNull();
    const bad = await call(
      listRuns,
      apiRequest('GET', `/scheduled-tasks/${task.id}/runs?cursor=bad`, { cookie }),
      { taskId: task.id },
    );
    expect(bad.status).toBe(400);
    // A job already queued for a task that is paused meanwhile does nothing but record the skip.
    await app.db.query(
      `insert into ops.job (account_id, kind, payload, run_at, created_at, updated_at)
       values ($1, 'scheduled_task.run', jsonb_build_object('taskId', $2::text, 'scheduledFor', $3::text, 'localDate', '2030-01-01'), $4, $4, $4)`,
      [app.owner.accountId, task.id, app.clock.now().toISOString(), app.clock.now()],
    );
    await app.db.query(`update public.scheduled_task set status = 'paused', paused_reason = 'owner'`);
    setNow(app, new Date(app.clock.now().getTime() + MINUTE));
    await app.tick();
    await app.settle();
    const all = await runs(task.id, '?limit=10');
    expect(all.items.find((r) => r.errorCode === 'TASK_PAUSED')).toBeDefined();
  });
});
