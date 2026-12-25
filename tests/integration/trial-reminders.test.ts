import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createTestApp, type TestApp } from './support/app';

/** CR-020 (RULE-132, ADR-040 §4): the account owner hears 3 days and 1 day before the trial ends, and when it has ended. */

let app: TestApp;
let accountId: string;
beforeEach(async () => {
  app = await createTestApp();
  accountId = app.owner.accountId;
  await app.db.query(`update public.account set state = 'active', activated_at = now() where id = $1`, [
    accountId,
  ]);
});
afterEach(() => app.close());

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The account has one trial of `days` days that ends `left` ms from the test clock. */
async function trial(left: number, days = 14): Promise<Date> {
  const ends = new Date(app.clock.now().getTime() + left);
  await app.db.query(`delete from public.account_subscription where account_id = $1`, [accountId]);
  await app.db.query(
    `insert into public.account_subscription (account_id, plan_id, status, starts_at, ends_at, reason)
     select $1, id, 'trial', $2::timestamptz - make_interval(days => $3::int), $2, 'test'
     from platform.plan where code = 'trial-individual'`,
    [accountId, ends, days],
  );
  return ends;
}
/** The hourly step runs, then the e-mails go out. */
async function hourLater(ms = HOUR): Promise<void> {
  app.clock.advance(ms);
  await app.tick();
  await app.settle();
}
const titles = async () =>
  (
    await app.db.query<{ title: string }>(
      `select title from public.notification where account_id = $1 and dedupe_key like 'trial:%' order by created_at`,
      [accountId],
    )
  ).map((n) => n.title);
const english = () =>
  app.db.query(`update public.owner_settings set ui_language = 'en', report_language = 'en'`);

describe('US-127 trial reminders (RULE-132)', () => {
  it('RULE-132 three words about one trial, each once, in the app and by e-mail', async () => {
    await english();
    await trial(3 * DAY + 2 * HOUR);
    await hourLater();
    expect(await titles()).toEqual([]);
    await hourLater();
    await hourLater();
    expect(await titles()).toEqual([expect.stringMatching(/^Your trial ends on .*2026/u)]);
    await hourLater(2 * DAY);
    await hourLater();
    expect((await titles()).slice(1)).toEqual([expect.stringMatching(/^Less than one day left: /u)]);
    await hourLater(DAY);
    await hourLater();
    expect((await titles()).slice(2)).toEqual(['Your trial has ended']);
    // EC-232: the mail about the end goes out although the account cannot act any more.
    expect(app.email.sent.map((m) => m.message.title)).toEqual(await titles());
  });

  it('RULE-132 in the language of the owner', async () => {
    await app.db.query(`update public.owner_settings set ui_language = 'ar', report_language = 'ar'`);
    await trial(2 * DAY);
    await hourLater();
    expect(await titles()).toEqual([expect.stringMatching(/^تنتهي فترتك التجريبية في /u)]);
  });

  it('RULE-132 more time from staff: the new end date gets its own words', async () => {
    await english();
    await trial(2 * DAY);
    await hourLater();
    await trial(9 * DAY, 21);
    await hourLater();
    expect(await titles()).toHaveLength(1);
    await hourLater(6 * DAY);
    expect(await titles()).toHaveLength(2);
  });

  it('RULE-132 nothing for a short trial at its start, a paid plan, a late start of the jobs or an account set aside', async () => {
    await english();
    await trial(2 * DAY, 2);
    await hourLater();
    expect(await titles()).toEqual([]);
    await trial(-4 * DAY);
    await hourLater();
    await trial(2 * DAY);
    await app.db.query(`update public.account_subscription set status = 'active' where account_id = $1`, [
      accountId,
    ]);
    await hourLater();
    for (const state of ['read_only', 'deactivated']) {
      await trial(2 * DAY);
      await app.db.query(`update public.account set state = $2 where id = $1`, [accountId, state]);
      await hourLater();
    }
    expect(await titles()).toEqual([]);
  });
});
