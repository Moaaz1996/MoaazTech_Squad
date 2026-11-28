import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as getReport } from '@/app/api/v1/daily-reports/[reportId]/route';
import { GET as listReports } from '@/app/api/v1/daily-reports/route';
import { POST as sendNow } from '@/app/api/v1/daily-reports/send-now/route';
import { POST as decide } from '@/app/api/v1/kb/proposals/[proposalId]/decision/route';
import { POST as bulk } from '@/app/api/v1/kb/proposals/bulk-decision/route';
import { PATCH as patchSettings } from '@/app/api/v1/settings/route';
import { setContainerForTests } from '@/app/_server/container';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';
import {
  LIGHT_MODEL,
  agentId,
  connectAi,
  conversation,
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
 * Slice 7 daily report (US-026, US-027; FR-025..FR-027; RULE-021..RULE-025, RULE-053, RULE-054, RULE-058,
 * EC-029, EC-030, EC-049) through the job runner: the tick creates the report job at the owner's time, the light
 * model writes summaries and proposals (fake models, no network), NotificationService delivers it.
 */

let app: TestApp;
let cookie: string;

interface ReportView {
  id: string;
  reportDate: string;
  kind: string;
  status: string;
  aiUsed: boolean;
  content: string;
  coversFrom: string;
  coversTo: string;
  language: string;
  deliveredChannels: string[];
  proposals?: {
    id: string;
    number: number;
    text: string;
    scope: string;
    agentIds: string[];
    status: string;
    sourceThreadId: string | null;
  }[];
}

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
  cookie = await signInOwner(app);
});

async function reports(): Promise<ReportView[]> {
  const res = await call(listReports, apiRequest('GET', '/daily-reports', { cookie }));
  expect(res.status).toBe(200);
  const body = await json<{ items: ReportView[]; nextCursor: string | null }>(res);
  for (const item of body.items) expect(contractErrors('DailyReport', item)).toEqual([]);
  return body.items;
}

async function report(id: string): Promise<ReportView> {
  const res = await call(getReport, apiRequest('GET', `/daily-reports/${id}`, { cookie }), { reportId: id });
  expect(res.status).toBe(200);
  const body = await json<ReportView>(res);
  expect(contractErrors('DailyReport', body)).toEqual([]);
  return body;
}

async function dailyNotifications(): Promise<{ title: string; body: string | null; link: string | null }[]> {
  return app.db.query(
    `select title, body, link from public.notification where type = 'daily_report' order by created_at`,
  );
}

async function addTask(title: string, dueAt: Date | null, status = 'todo'): Promise<void> {
  await app.db.query(
    `insert into public.task (account_id, title, due_at, status, created_at, updated_at) values ($1, $2, $3, $4, $5, $5)`,
    [app.owner.accountId, title, dueAt, status, app.clock.now()],
  );
}

describe('daily report schedule and content (US-026)', () => {
  it('TC-080 US-026 the report is delivered at 21:00 Asia/Riyadh on the chosen channels and in-app', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    await conversation(app, 'Office lease', localAt(date, '10:00'), [
      { slug: 'legal', text: 'Check clause 4.' },
    ]);
    const prefs = await call(
      patchSettings,
      apiRequest('PATCH', '/settings', {
        cookie,
        body: { dailyReport: { enabled: true, time: '21:00', channels: ['in_app', 'email'] } },
      }),
    );
    expect(prefs.status).toBe(200);
    scriptModels(app, {
      report: { threads: [{ n: 1, bullets: ['Lease clause 4 reviewed'] }], proposals: [] },
    });

    await tickAt(app, new Date(localAt(date, '21:00').getTime() - 15_000));
    expect(await reports()).toEqual([]);
    await tickAt(app, new Date(localAt(date, '21:00').getTime() + 15_000));
    const [r] = await reports();
    expect(r).toMatchObject({ kind: 'scheduled', status: 'sent', aiUsed: true, language: 'en' });
    expect(r!.deliveredChannels).toEqual(['email', 'in_app']);
    expect(r!.content).toContain('Lease clause 4 reviewed');
    const [n] = await dailyNotifications();
    expect(n!.title).toBe(`Daily report — ${r!.reportDate}`);
    expect(n!.link).toBe(`/reports/${r!.id}`);
    expect(app.email.sent.map((s) => s.message.title)).toContain(n!.title);
    // A second tick the same evening does nothing (RULE-021: one scheduled report per local date).
    await tickAt(app, new Date(localAt(date, '21:00').getTime() + 120_000));
    expect(await reports()).toHaveLength(1);
  });

  it('TC-081 TC-112 TC-032 US-026 content: summaries per conversation, exactly 10 proposals, stale items, overdue task, results; light model', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    const legal = await agentId(app, 'legal');
    const t1 = await conversation(app, 'Office lease', localAt(date, '10:00'), [
      { slug: 'legal', text: 'Notice period is 60 days.' },
    ]);
    await conversation(app, 'Budget', localAt(date, '11:00'), [
      { slug: 'finance', text: 'Budget is 20,000.' },
    ]);
    // A stale KB item (RULE-019), an overdue task in progress (TC-112), a task and a reminder for tomorrow.
    await app.db.query(`select set_config('msq.kb_owner_action', 'on', false)`);
    await app.db.query(
      `insert into public.kb_item (account_id, title, body, scope, source_type, content_hash, valid_until)
       values ($1, 'VAT rate 2025', 'VAT is 15 %', 'shared', 'manual', 'h-stale', '2026-01-01')`,
      [app.owner.accountId],
    );
    await app.db.query(`select set_config('msq.kb_owner_action', 'off', false)`);
    await addTask('Send the contract', localAt(date, '09:00', 'Asia/Riyadh', -1), 'in_progress');
    await addTask('Call the bank', localAt(date, '10:00', 'Asia/Riyadh', 1));
    await app.db.query(
      `insert into public.reminder (account_id, text, due_at, time_zone, channels, status, created_at, updated_at)
       values ($1, 'Pay rent', $2, 'Asia/Riyadh', array['in_app'], 'scheduled', $3, $3)`,
      [app.owner.accountId, localAt(date, '09:30', 'Asia/Riyadh', 1), app.clock.now()],
    );
    // A tracking result since the last report.
    const [task] = await app.db.query<{ id: string }>(
      `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time, channels, status)
       values ($1, $2, 'SAMA circulars', 'daily', '08:00', array['in_app'], 'paused') returning id`,
      [app.owner.accountId, legal],
    );
    await app.db.query(
      `insert into public.task_run (account_id, scheduled_task_id, local_date, scheduled_for, status, new_items, finished_at)
       values ($1, $2, $3::date, $4, 'succeeded', 2, $4)`,
      [app.owner.accountId, task!.id, `${date.year}-${date.month}-${date.day}`, localAt(date, '08:00')],
    );
    const proposals = Array.from({ length: 14 }, (_, i) => ({
      text: `Fact number ${i + 1} worth keeping`,
      n: 1,
      agent: i === 1 ? 'Legal' : null,
    }));
    scriptModels(app, {
      report: {
        threads: [
          { n: 1, bullets: ['Notice period confirmed'] },
          { n: 2, bullets: ['Budget agreed'] },
        ],
        proposals,
      },
    });

    await tickAt(app, localAt(date, '21:00'));
    const [summary] = await reports();
    const r = await report(summary!.id);
    expect(r.content).toContain('**Office lease**');
    expect(r.content).toContain('Notice period confirmed');
    expect(r.content).toContain('Budget agreed');
    expect(r.content).toContain('VAT rate 2025 (valid until 2026-01-01)');
    expect(r.content).toMatch(/Overdue tasks\n- Send the contract \(.+\) — overdue/u);
    expect(r.content).toMatch(/Tasks due tomorrow\n- Call the bank/u);
    expect(r.content).toMatch(/Reminders tomorrow\n- Pay rent/u);
    expect(r.content).toContain('SAMA circulars: 2 new items');
    // RULE-022: 14 candidates → exactly 10 proposals, numbered 1..10, 7 days to decide (RULE-024).
    expect(r.proposals).toHaveLength(10);
    expect(r.proposals!.map((p) => p.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(r.proposals!.every((p) => p.status === 'pending' && p.sourceThreadId === t1)).toBe(true);
    expect(r.proposals![1]).toMatchObject({ scope: 'agents', agentIds: [legal] });
    expect(r.content).toContain('10. Fact number 10 worth keeping');
    expect(r.content).not.toContain('Fact number 11');
    // RULE-058: Legal and Finance answers were summarised, so their disclaimers end the report.
    expect(r.content).toContain('This is information, not licensed legal advice.');
    expect(r.content).toContain('This is information, not licensed financial advice.');
    // TC-032 / RULE-053: one call, with the light model.
    const reportCalls = app.models.calls.filter((c) => c.system.includes("owner's daily report"));
    expect(reportCalls).toHaveLength(1);
    expect(reportCalls[0]!.target.modelId).toBe(LIGHT_MODEL);
    expect((await dailyNotifications())[0]!.body).toBe(
      '2 conversations · 10 proposals · 1 overdue · 2 due tomorrow · 1 tracking results',
    );
  });

  it('TC-082 US-026 a quiet day with 2 tasks due tomorrow gets a short report with 0 AI calls', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    await addTask('Renew licence', localAt(date, '10:00', 'Asia/Riyadh', 1));
    await addTask('Pay supplier', localAt(date, '12:00', 'Asia/Riyadh', 1));
    await tickAt(app, localAt(date, '21:00'));
    const [r] = await reports();
    expect(r).toMatchObject({ aiUsed: false, status: 'sent' });
    expect(r!.content).toContain('No chat activity in this period.');
    expect(r!.content).toContain('Renew licence');
    expect(r!.content).toContain('Pay supplier');
    expect(app.models.calls).toHaveLength(0);
    expect((await dailyNotifications())[0]!.body).toBe('No chat activity · 2 due tomorrow');
  });

  it('TC-083 TC-196 US-026 nothing at all to report (only an out-of-date KB item): no report and no notification', async () => {
    const { date } = nextDay(app);
    // A stale knowledge item alone does not make a report.
    await app.db.query(`select set_config('msq.kb_owner_action', 'on', false)`);
    await app.db.query(
      `insert into public.kb_item (account_id, body, scope, source_type, content_hash, valid_until)
       values ($1, 'Old fact', 'shared', 'manual', 'h-old', '2026-01-01')`,
      [app.owner.accountId],
    );
    await app.db.query(`select set_config('msq.kb_owner_action', 'off', false)`);
    await tickAt(app, localAt(date, '21:00'));
    expect(await reports()).toEqual([]);
    expect(await dailyNotifications()).toEqual([]);
    expect(app.models.calls).toHaveLength(0);
  });

  it("TC-084 US-026 time changed to 08:00 after today's report: no second report today, next one tomorrow 08:00", async () => {
    const { date } = nextDay(app);
    await addTask('Follow up', localAt(date, '10:00', 'Asia/Riyadh', 1));
    await tickAt(app, localAt(date, '21:00'));
    expect(await reports()).toHaveLength(1);
    setNow(app, localAt(date, '21:30'));
    const res = await call(
      patchSettings,
      apiRequest('PATCH', '/settings', {
        cookie,
        body: { dailyReport: { enabled: true, time: '08:00', channels: ['in_app'] } },
      }),
    );
    expect(res.status).toBe(200);
    await tickAt(app, localAt(date, '21:31'));
    expect(await reports()).toHaveLength(1);
    await tickAt(app, localAt(date, '07:59', 'Asia/Riyadh', 1));
    expect(await reports()).toHaveLength(1);
    await addTask('Another', localAt(date, '10:00', 'Asia/Riyadh', 2));
    await tickAt(app, localAt(date, '08:00', 'Asia/Riyadh', 1));
    const list = await reports();
    expect(list).toHaveLength(2);
    expect(list[0]!.kind).toBe('scheduled');
  });

  it('TC-085 US-026 "send today\'s report" at 15:00: sent now as on-demand; the 21:00 report still comes, covering since 15:00', async () => {
    const { date } = nextDay(app);
    await addTask('Prepare slides', localAt(date, '10:00', 'Asia/Riyadh', 1));
    setNow(app, localAt(date, '15:00'));
    const res = await postJson(sendNow, '/daily-reports/send-now', cookie, undefined);
    expect(res.status).toBe(202);
    const { jobId } = await json<{ jobId: string }>(res);
    expect(jobId).toMatch(/^[0-9a-f-]{36}$/u);
    await app.settle();
    const [onDemand] = await reports();
    expect(onDemand).toMatchObject({ kind: 'on_demand', status: 'sent' });
    expect((await dailyNotifications())[0]!.title).toBe(`Report on request — ${onDemand!.reportDate}`);
    await tickAt(app, localAt(date, '21:00'));
    const [scheduled] = await reports();
    expect(scheduled).toMatchObject({ kind: 'scheduled', coversFrom: localAt(date, '15:00').toISOString() });
    expect(scheduled!.reportDate).toBe(onDemand!.reportDate);
  });

  it('TC-197 US-026 on demand with nothing to report: a one-line report; switched off: no scheduled report', async () => {
    const { date } = nextDay(app);
    setNow(app, localAt(date, '12:00'));
    await postJson(sendNow, '/daily-reports/send-now', cookie, undefined);
    await app.settle();
    const [r] = await reports();
    expect(r!.content).toMatch(/Nothing to report since/u);
    await app.db.query(`update public.owner_settings set daily_report_enabled = false`);
    await addTask('Something', localAt(date, '10:00', 'Asia/Riyadh', 1));
    await tickAt(app, localAt(date, '21:00'));
    expect(await reports()).toHaveLength(1);
  });

  it('EC-049 TC-021 US-026 hard stop on and budget reached: lists only, no AI summary', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    await conversation(app, 'Pricing', localAt(date, '10:00'), [{ slug: 'finance', text: 'Price is fine.' }]);
    await app.db.query(
      `update public.owner_settings set budget_unit = 'tokens', budget_amount = 10, budget_hard_stop = true`,
    );
    await app.db.query(
      `insert into public.ai_usage (account_id, connection_id, model_id, job_kind, tokens_in, tokens_out, usage_month, created_at)
       select $1, id, 'main-1', 'chat', 50, 50, date_trunc('month', $2::timestamptz)::date, $2 from public.ai_connection`,
      [app.owner.accountId, app.clock.now()],
    );
    await tickAt(app, localAt(date, '21:00'));
    const [r] = await reports();
    expect(r).toMatchObject({ aiUsed: false });
    expect(r!.content).toContain('Summaries paused: the monthly AI budget is reached and hard stop is on.');
    expect(r!.content).toContain('**Pricing**');
    expect(app.models.calls).toHaveLength(0);
  });

  it('US-026 the AI service is down: retried, then the report goes out with lists only', async () => {
    const { date } = nextDay(app);
    await connectAi(app);
    await conversation(app, 'Hiring', localAt(date, '10:00'), [
      { slug: 'hr', text: 'Probation is 90 days.' },
    ]);
    scriptModels(app, { fail: { status: 500 } });
    await tickAt(app, localAt(date, '21:00'));
    expect(await reports()).toEqual([]);
    await tickAt(app, localAt(date, '21:06'));
    expect(await reports()).toEqual([]);
    await tickAt(app, localAt(date, '21:22'));
    const [r] = await reports();
    expect(r!.content).toContain('Summaries not available: the AI service did not answer.');
    expect(r!.content).not.toContain('not licensed HR');
  });

  it('US-026 RULE-055 the report is written in the report language (Arabic)', async () => {
    const { date } = nextDay(app);
    await app.db.query(`update public.owner_settings set report_language = 'ar'`);
    await addTask('مراجعة العقد', localAt(date, '10:00', 'Asia/Riyadh', 1));
    await tickAt(app, localAt(date, '21:00'));
    const [r] = await reports();
    expect(r!.language).toBe('ar');
    expect(r!.content).toContain('التقرير اليومي');
    expect(r!.content).toContain('مهام مستحقة غدًا');
    expect((await dailyNotifications())[0]!.title).toMatch(/^التقرير اليومي — /u);
  });

  it('API-061 unknown report → 404; API-060 pages with a cursor', async () => {
    const res = await call(
      getReport,
      apiRequest('GET', '/daily-reports/00000000-0000-4000-8000-000000000000', { cookie }),
      {
        reportId: '00000000-0000-4000-8000-000000000000',
      },
    );
    expect(res.status).toBe(404);
    const { date } = nextDay(app);
    for (const h of ['10:00', '11:00', '12:00']) {
      setNow(app, localAt(date, h));
      await postJson(sendNow, '/daily-reports/send-now', cookie, undefined);
      await app.settle();
    }
    const first = await call(listReports, apiRequest('GET', '/daily-reports?limit=2', { cookie }));
    const page = await json<{ items: ReportView[]; nextCursor: string }>(first);
    expect(page.items).toHaveLength(2);
    const second = await call(
      listReports,
      apiRequest('GET', `/daily-reports?limit=2&cursor=${page.nextCursor}`, { cookie }),
    );
    const rest = await json<{ items: ReportView[]; nextCursor: string | null }>(second);
    expect(rest.items).toHaveLength(1);
    expect(rest.nextCursor).toBeNull();
    const bad = await call(listReports, apiRequest('GET', '/daily-reports?cursor=bad', { cookie }));
    expect(bad.status).toBe(400);
  });
});

describe('proposals from the daily report (US-027)', () => {
  async function reportWithProposals(n: number): Promise<ReportView> {
    const { date } = nextDay(app);
    await connectAi(app);
    await conversation(app, 'Supplier terms', localAt(date, '10:00'), [
      { slug: 'legal', text: 'Payment in 30 days.' },
    ]);
    scriptModels(app, {
      report: {
        threads: [{ n: 1, bullets: ['Terms reviewed'] }],
        proposals: Array.from({ length: n }, (_, i) => ({
          text: `Supplier rule ${i + 1}: pay within ${30 + i} days`,
          n: 1,
          agent: null,
        })),
      },
    });
    await tickAt(app, localAt(date, '21:00'));
    const [r] = await reports();
    return report(r!.id);
  }

  it('TC-086 US-027 accept proposal 2 after editing its text and scope: the edited item is stored with that scope', async () => {
    const r = await reportWithProposals(3);
    const legal = await agentId(app, 'legal');
    const p2 = r.proposals![1]!;
    const res = await postJson(
      decide,
      `/kb/proposals/${p2.id}/decision`,
      cookie,
      {
        decision: 'accept',
        editedText: 'Suppliers are paid within 45 days.',
        scope: 'agents',
        agentIds: [legal],
      },
      { proposalId: p2.id },
    );
    expect(res.status).toBe(200);
    const [item] = await app.db.query<{ body: string; scope: string; source_type: string; agents: string[] }>(
      `select k.body, k.scope, k.source_type, array(select agent_id::text from public.kb_item_agent a where a.kb_item_id = k.id) as agents
       from public.kb_item k`,
    );
    expect(item).toEqual({
      body: 'Suppliers are paid within 45 days.',
      scope: 'agents',
      source_type: 'daily_report',
      agents: [legal],
    });
    const after = await report(r.id);
    expect(after.proposals!.map((p) => p.status)).toEqual(['pending', 'accepted', 'pending']);
    // EC-045: a second decision on the same proposal is refused.
    const again = await postJson(
      decide,
      `/kb/proposals/${p2.id}/decision`,
      cookie,
      { decision: 'reject' },
      { proposalId: p2.id },
    );
    expect(again.status).toBe(409);
  });

  it('TC-087 US-027 reject all: no proposal from that report is stored', async () => {
    const r = await reportWithProposals(5);
    const res = await postJson(bulk, '/kb/proposals/bulk-decision', cookie, {
      decision: 'reject_all',
      dailyReportId: r.id,
    });
    expect(res.status).toBe(200);
    expect((await app.db.query(`select 1 from public.kb_item`)).length).toBe(0);
    expect((await report(r.id)).proposals!.every((p) => p.status === 'rejected')).toBe(true);
  });

  it('TC-089 US-027 report proposals expire after 7 days undecided: 6 d 23 h kept, 7 d expired, none stored', async () => {
    const r = await reportWithProposals(1);
    const created = Date.parse(r.coversTo);
    setNow(app, new Date(created + (7 * 24 - 1) * 3600_000));
    expect((await report(r.id)).proposals![0]!.status).toBe('pending');
    setNow(app, new Date(created + 7 * 24 * 3600_000));
    expect((await report(r.id)).proposals![0]!.status).toBe('expired');
    expect((await app.db.query(`select 1 from public.kb_item`)).length).toBe(0);
  });
});
