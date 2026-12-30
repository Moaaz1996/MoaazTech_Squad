import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { GET as getSettings, PATCH as patchSettings } from '@/app/api/v1/admin/settings/route';
import { claimDailySummary, dailySummaryFacts, endDailySummary, type getSystemDb } from '@/jobs/system';
import { publicContactEmail } from '@/app/_server/public-contact';
import { dailySummaryMail, type DailySummaryFacts } from '@/modules/staff';

import { contractErrors } from '../support/openapi';
import { APP_ORIGIN, call, createTestApp, type TestApp } from './support/app';
import {
  auditLog,
  invitationLink,
  PLATFORM_OWNER_EMAIL,
  PLATFORM_OWNER_ID,
  setUpOwner,
  setUpStaff,
  STAFF_ENV,
  staffRequest,
} from './support/staff';

/** SEC-079 (CR-020 C3, DEV-261): one e-mail a day to the platform owner, set up in the portal. */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let app: TestApp;
let owner: string;
beforeEach(async () => {
  app = await createTestApp({
    ...STAFF_ENV,
    APP_HOST: 'app.example.test',
    ADMIN_HOST: new URL(APP_ORIGIN).host,
  });
  owner = (await setUpOwner(app)).cookie;
  app.codeMailer.service.length = 0;
  // The test clock says 21 November 2026, 12:00 in Riyadh; the last summary came one day before.
  await setting(`summary_sent_on = '2026-11-20', summary_covered_until = '2026-11-20T05:00:00Z'`);
  await app.db.query(`update public.account set created_at = '2026-11-01'`);
});
afterEach(() => app.close());

const setting = (values: string) => app.db.query(`update platform.setting set ${values}`);
const now = () => app.clock.now();
const mails = () => app.codeMailer.service;
const systemDb = () => app.db as unknown as ReturnType<typeof getSystemDb>;
const lastMail = () => mails().at(-1)!;

async function newTeam(name: string, at = new Date(now().getTime() - HOUR)): Promise<void> {
  await app.db.query(
    `insert into public.account (type, name, state, activated_at, created_at)
     values ('organization', $1, 'active', $2, $2)`,
    [name, at],
  );
}
async function trialEnds(accountId: string, inMs: number): Promise<void> {
  await app.db.query(`update public.account set state = 'active' where id = $1`, [accountId]);
  await app.db.query(`delete from public.account_subscription where account_id = $1`, [accountId]);
  await app.db.query(
    `insert into public.account_subscription (account_id, plan_id, status, starts_at, ends_at, reason)
     select $1, id, 'trial', $2::timestamptz - interval '14 days', $2, 'test'
     from platform.plan where code = 'FI-001'`,
    [accountId, new Date(now().getTime() + inMs)],
  );
}
async function audit(
  staffId: string,
  role: string,
  action: string,
  times = 1,
  outcome = 'done',
): Promise<void> {
  await app.db.query(
    `insert into platform.staff_audit (at, actor_staff_id, actor_role, action, outcome)
     select $1, $2, $3, $4, $5 from generate_series(1, $6::int)`,
    [new Date(now().getTime() - HOUR), staffId, role, action, outcome, times],
  );
}
async function error(code: string, count: number, at = now().getTime() - HOUR): Promise<void> {
  await app.db.query(
    `insert into platform.error_log (region, action, error_code, bucket, count, first_at, last_at)
     values ('eu', 'POST /api/v1/tasks', $1, $2, $3, $2, $2)`,
    [code, new Date(at), count],
  );
}
async function subAdmin(email: string): Promise<{ cookie: string; staffId: string }> {
  const { cookie } = await setUpStaff(app, email, await invitationLink(app, email, ['accounts.view']));
  const [row] = await app.db.query<{ id: string }>(`select id from platform.staff where email_norm = $1`, [
    email,
  ]);
  return { cookie, staffId: row!.id };
}
const change = (cookie: string, body: unknown) =>
  call(patchSettings, staffRequest('PATCH', '/admin/settings', { cookie, body }));

describe('SEC-079 the daily summary e-mail', () => {
  it('tells new accounts, trials that end, changes by sub-admins and errors, and names no customer', async () => {
    const { staffId } = await subAdmin('huda.staff@example.test');
    app.codeMailer.service.length = 0;
    await newTeam('SECRET Trading Co');
    await newTeam('Old Co', new Date('2026-11-19T10:00:00Z')); // before the last summary
    await trialEnds(app.owner.accountId, 2 * DAY);
    await audit(staffId, 'account_manager', 'limits.change', 2);
    await audit(staffId, 'account_manager', 'account.state_change');
    // Not in the summary: looking, refused tries, own sign-in matters, and what the owner did.
    await audit(staffId, 'account_manager', 'account.view');
    await audit(staffId, 'account_manager', 'limits.change', 1, 'refused');
    await audit(staffId, 'account_manager', 'staff.sign_in');
    await audit(PLATFORM_OWNER_ID, 'platform_owner', 'plan.change');
    await error('AI_TIMEOUT', 7);
    await error('OLD_ERROR', 9, Date.parse('2026-11-19T10:00:00Z'));
    await app.tick();
    expect(mails()).toHaveLength(1);
    const mail = lastMail();
    expect(mail).toMatchObject({
      to: PLATFORM_OWNER_EMAIL,
      language: 'en',
      subject: 'Your daily summary of MoaazTech Squad',
      link: {
        label: 'Open the admin portal',
        url: `${APP_ORIGIN}/en/admin`,
      },
    });
    expect(mail.paragraphs).toEqual([
      'This happened since your last summary:',
      'New accounts: 1 (personal: 0, teams: 1)',
      expect.stringMatching(/^Trials that end in the next 3 days: 1\. The first one ends on .*2026.*\.$/u),
      'Changes made by sub-admins: 3',
      expect.stringMatching(/^• huda\.staff@example\.test: .+, 2 ×$/u),
      '• huda.staff@example.test: Changed the state of an account, 1 ×',
      'Errors in the app: 7',
      '• AI_TIMEOUT (POST /api/v1/tasks), 7 ×',
    ]);
    expect(JSON.stringify(mail)).not.toContain('SECRET');
  });

  it('comes once a day, at the chosen time in Riyadh, and starts where the last one stopped', async () => {
    await setting(`summary_time = '12:30'`);
    await newTeam('One Co');
    await app.tick();
    expect(mails()).toHaveLength(0); // 12:00 in Riyadh
    app.clock.advance(HOUR / 2);
    await app.tick();
    await app.tick();
    expect(mails()).toHaveLength(1);
    app.clock.advance(DAY - HOUR);
    await newTeam('Two Co');
    await app.tick();
    expect(mails()).toHaveLength(1);
    app.clock.advance(HOUR);
    await app.tick();
    expect(mails()).toHaveLength(2);
    expect(lastMail().paragraphs[1]).toBe('New accounts: 1 (personal: 0, teams: 1)');
  });

  it('sends nothing on a day without news, or when it is off; the time goes on', async () => {
    await app.tick();
    expect(mails()).toHaveLength(0);
    const covered = async () =>
      (await app.db.query<{ at: Date }>(`select summary_covered_until as at from platform.setting`))[0]!.at;
    expect(new Date(await covered())).toEqual(now());
    app.clock.advance(DAY);
    await newTeam('One Co');
    await setting(`summary_enabled = false`);
    await app.tick();
    expect(mails()).toHaveLength(0);
    // Long off: the first one after that tells at most 7 days.
    app.clock.advance(9 * DAY);
    await newTeam('Two Co');
    await setting(`summary_enabled = true`);
    await app.tick();
    expect(lastMail().paragraphs).toEqual([expect.any(String), 'New accounts: 1 (personal: 0, teams: 1)']);
  });

  it('is tried again after 15 minutes when the e-mail could not go out', async () => {
    await newTeam('One Co');
    app.codeMailer.down = true;
    await app.tick();
    app.codeMailer.down = false;
    app.clock.advance(14 * 60_000);
    await app.tick();
    expect(mails()).toHaveLength(0);
    app.clock.advance(60_000);
    await app.tick();
    await app.tick();
    expect(mails()).toHaveLength(1);
  });

  it('two ticks at once take the day only once; a day that broke off is in the next summary', async () => {
    await newTeam('One Co');
    const both = await Promise.all([
      claimDailySummary(systemDb(), now()),
      claimDailySummary(systemDb(), now()),
    ]);
    expect(both.filter(Boolean)).toHaveLength(1);
    app.clock.advance(DAY);
    await app.tick();
    expect(lastMail().paragraphs[1]).toBe('New accounts: 1 (personal: 0, teams: 1)');
    const [row] = await app.db.query<{ day: string }>(
      `select summary_sent_on::text as day from platform.setting`,
    );
    expect(row!.day).toBe('2026-11-22');
  });

  it('goes to nobody while there is no active platform owner', async () => {
    await newTeam('One Co');
    await app.db.transaction(async (tx) => {
      await tx.query(`select set_config('msq.platform_owner_change', 'on', true)`);
      await tx.query(`update platform.staff set state = 'removed' where role = 'platform_owner'`);
    });
    expect(await claimDailySummary(systemDb(), now())).toBeNull();
  });

  it('only counts the topics that are wanted; long lists are cut and say so', async () => {
    const { staffId } = await subAdmin('huda.staff@example.test');
    await setting(`summary_topics = '{errors}'`);
    await newTeam('One Co');
    await audit(staffId, 'account_manager', 'limits.change');
    for (let i = 1; i <= 7; i += 1) await error(`CODE_${i}`, i);
    const due = await claimDailySummary(systemDb(), now());
    const facts = await dailySummaryFacts(systemDb(), due!);
    await endDailySummary(systemDb(), due!, true);
    expect(facts).toMatchObject({ newAccounts: null, trialsEnding: null, staffChanges: null });
    const { paragraphs } = dailySummaryMail(facts, 'en')!;
    expect(paragraphs).toHaveLength(8); // the start, the total, five codes, the rest
    expect(paragraphs.slice(1, 3)).toEqual(['Errors in the app: 28', '• CODE_7 (POST /api/v1/tasks), 7 ×']);
    expect(paragraphs.at(-1)).toBe('• and 3 more');
  });

  it('is written in Arabic too, with accounts that wait', () => {
    const facts: DailySummaryFacts = {
      newAccounts: { personal: 2, teams: 0, waiting: 1 },
      trialsEnding: { count: 0, first: null },
      staffChanges: { count: 1, items: [{ email: null, action: 'new.action', count: 1 }] },
      errors: null,
    };
    const mail = dailySummaryMail(facts, 'ar')!;
    expect(mail.paragraphs.join('\n')).not.toMatch(/\{\w+\}/u);
    expect(mail.paragraphs).toHaveLength(5);
    expect(dailySummaryMail({ ...facts, newAccounts: null, staffChanges: null }, 'ar')).toBeNull();
  });
});

describe('API-226 API-227 the settings of the daily summary', () => {
  const summary = { enabled: true, time: '17:30', topics: ['errors', 'new_accounts'], language: 'ar' };

  it('RULE-117 the platform owner changes it with a reason; it is in the audit log and counts at once', async () => {
    const before = await call(getSettings, staffRequest('GET', '/admin/settings', { cookie: owner }));
    const body = await before.json();
    expect(contractErrors('PlatformSettings', body)).toEqual([]);
    expect(body).toMatchObject({
      dailySummary: {
        enabled: true,
        time: '08:00',
        topics: ['new_accounts', 'trials_ending', 'staff_changes', 'errors'],
        language: 'en',
      },
    });
    const res = await change(owner, { dailySummary: summary, reason: 'Afternoon is better' });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ dailySummary: summary, automaticTrialStart: true });
    const entry = (await auditLog(app)).filter((e) => e.action === 'setting.change');
    expect(entry).toMatchObject([
      {
        actor_staff_id: PLATFORM_OWNER_ID,
        reason: 'Afternoon is better',
        before: { summaryTime: '08:00', summaryLanguage: 'en' },
        after: { dailySummary: true, summaryTime: '17:30', summaryTopics: summary.topics },
      },
    ]);
    await newTeam('One Co');
    await app.tick();
    expect(mails()).toHaveLength(0);
    app.clock.advance(6 * HOUR);
    await app.tick();
    expect(lastMail()).toMatchObject({ language: 'ar', subject: expect.stringContaining('ملخصك اليومي') });
  });

  it('refuses a wrong time, topic or language, no reason, and everybody but the platform owner', async () => {
    for (const wrong of [
      { ...summary, time: '08:15' },
      { ...summary, time: '24:00' },
      { ...summary, topics: [] },
      { ...summary, topics: ['errors', 'errors'] },
      { ...summary, topics: ['passwords'] },
      { ...summary, language: 'fr' },
      { enabled: false },
    ])
      expect((await change(owner, { dailySummary: wrong, reason: 'x' })).status).toBe(400);
    expect((await change(owner, { dailySummary: summary })).status).toBe(400);
    expect((await change(owner, { reason: 'x' })).status).toBe(400);
    const { cookie, staffId } = await subAdmin('huda.staff@example.test');
    expect((await change(cookie, { dailySummary: summary, reason: 'x' })).status).toBe(403);
    await expect(
      app.db.query(`select staff_view.set_daily_summary($1, true, '08:00', '{errors}', 'en', 'x', null)`, [
        staffId,
      ]),
    ).rejects.toThrow(/FORBIDDEN/u);
    const [row] = await app.db.query<{ t: string }>(`select summary_time::text as t from platform.setting`);
    expect(row!.t).toBe('08:00:00');
  });
});

describe('US-159 TC-551 the contact address of the landing page (API-226, API-227; CR-031)', () => {
  const landing = () => publicContactEmail(app.container.globalDb);
  const changes = async () => (await auditLog(app)).filter((e) => e.action === 'setting.change');

  it('RULE-162 the platform owner sets, changes and removes it without a reason; the page follows at once', async () => {
    const first = await call(getSettings, staffRequest('GET', '/admin/settings', { cookie: owner }));
    expect(await first.json()).toMatchObject({ contactEmail: null });
    expect(await landing()).toBeNull();
    const res = await change(owner, { contactEmail: ' hello@example.test ' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(contractErrors('PlatformSettings', body)).toEqual([]);
    expect(body).toMatchObject({ contactEmail: 'hello@example.test', dailySummary: { time: '08:00' } });
    expect(await landing()).toBe('hello@example.test');
    expect((await change(owner, { contactEmail: 'hello@example.test' })).status).toBe(200); // nothing new, no entry
    expect((await change(owner, { contactEmail: null })).status).toBe(200);
    expect(await landing()).toBeNull();
    expect(await changes()).toMatchObject([
      {
        actor_staff_id: PLATFORM_OWNER_ID,
        reason: null,
        before: { contactEmail: null },
        after: { contactEmail: 'hello@example.test' },
      },
      { before: { contactEmail: 'hello@example.test' }, after: { contactEmail: null } },
    ]);
  });

  it('refuses a wrong address and everybody but the platform owner; other settings still need a reason', async () => {
    for (const contactEmail of ['', 'hello', 'hello@', 'a b@example.test', `${'a'.repeat(250)}@example.test`])
      expect((await change(owner, { contactEmail })).status, contactEmail).toBe(400);
    const both = { contactEmail: 'hello@example.test', automaticTrialStart: false };
    expect((await change(owner, both)).status).toBe(400);
    const { cookie, staffId } = await subAdmin('huda.staff@example.test');
    expect((await change(cookie, { contactEmail: 'hello@example.test' })).status).toBe(403);
    await expect(
      app.db.query(`select staff_view.set_contact_email($1, 'hello@example.test', null)`, [staffId]),
    ).rejects.toThrow(/FORBIDDEN/u);
    expect(await landing()).toBeNull();
    expect(await changes()).toEqual([]);
  });

  it('US-171 RULE-173 the platform owner opens and closes Teams without a reason, with an audit entry; nobody else can', async () => {
    const opened = await change(owner, { teamsChannel: true });
    expect(opened.status).toBe(200);
    const settings = (await opened.json()) as { teamsChannel: boolean };
    expect(settings.teamsChannel).toBe(true);
    expect(contractErrors('PlatformSettings', settings)).toEqual([]);
    await change(owner, { teamsChannel: true }); // no change, no second entry
    await change(owner, { teamsChannel: false });
    expect(await changes()).toMatchObject([
      { before: { teamsChannel: false }, after: { teamsChannel: true } },
      { before: { teamsChannel: true }, after: { teamsChannel: false } },
    ]);
    const { cookie, staffId } = await subAdmin('huda.staff@example.test');
    expect((await change(cookie, { teamsChannel: true })).status).toBe(403);
    await expect(
      app.db.query(`select staff_view.set_teams_channel($1, true, null)`, [staffId]),
    ).rejects.toThrow(/FORBIDDEN/u);
  });

  it('EC-326 when the database does not answer, the page is shown without a contact', async () => {
    const down = { ...app.container.globalDb, query: () => Promise.reject(new Error('down')) };
    expect(await publicContactEmail(down)).toBeNull();
  });
});
