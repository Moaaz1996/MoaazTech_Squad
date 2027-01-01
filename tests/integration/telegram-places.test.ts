import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as webhook } from '@/app/api/v1/channels/telegram/webhook/route';
import { withAccountContext } from '@/lib/db/context';

import { FakeTelegramTransport } from '../support/fake-telegram';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { asMember, seedAccount, seedMember, seedOrganization } from './support/db';
import { endPlan, givePlan } from './support/plan';

/** CR-026 (FR-175, RULE-105, RULE-118): TC-540, Telegram for a person with an own account and a team; DEF-042. */
const SECRET = 'tg-webhook-secret-test-only';
const SARA_TG = 555_101; // own account + member of Alpha Co
const ALI_TG = 555_102; // member of Alpha Co only
const STRANGER_TG = 555_103;

let app: TestApp;
let own: string;
let sara: string;
let team: string;
let ali: string;
const tg = new FakeTelegramTransport();
let updateId = 1;

const hook = async (update: Record<string, unknown>) => {
  const res = await call(
    webhook,
    apiRequest('POST', '/channels/telegram/webhook', {
      body: update,
      csrf: false,
      headers: { 'x-telegram-bot-api-secret-token': SECRET },
    }),
  );
  expect(res.status).toBe(200);
  await app.settle();
};
const person = (id: number) => ({ id, is_bot: false, first_name: 'Sara', language_code: 'en' });
const say = (text: string, from = SARA_TG) =>
  hook({
    update_id: ++updateId,
    message: { message_id: updateId, from: person(from), chat: { id: from, type: 'private' }, text },
  });
const press = (data: string, from = SARA_TG) =>
  hook({
    update_id: ++updateId,
    callback_query: {
      id: `cb${updateId}`,
      from: person(from),
      message: { message_id: 900, chat: { id: from, type: 'private' } },
      data,
    },
  });
const link = async (accountId: string, userId: string, from: number) => {
  const { code } = await withAccountContext({ accountId, userId, actor: 'member' }, () =>
    app.container.channels.createLinkCode(accountId),
  );
  await say(`/start ${code}`, from);
};
const last = () => tg.last()!;
const buttons = () => last().buttons.flat();
const button = (text: string) => buttons().find((b) => b.text === text)!.data;
const notes = async () =>
  (
    await app.db.query<{ account_id: string; body: string }>(
      `select account_id, title as body from public.task order by created_at, title`,
    )
  ).map((n) => `${n.account_id === own ? 'own' : 'team'}: ${n.body}`);
const active = () =>
  app.db.query<{ account_id: string; owner_user_id: string }>(
    `select account_id, owner_user_id from public.channel_link where status = 'active' order by external_user_id`,
  );
const alerts = async () =>
  (
    await app.db.query(
      `select 1 from public.notification where owner_user_id = $1 and source_type = 'channel_link'`,
      [sara],
    )
  ).length;
const join = () =>
  app.db.query(
    `insert into public.membership (account_id, user_id, role, account_type) values ($1, $2, 'member', 'organization')
     on conflict (account_id, user_id) do update set state = 'active', ended_at = null, ended_by = null, private_purge_at = null`,
    [team, sara],
  );

beforeAll(async () => {
  app = await createTestApp(
    { TELEGRAM_WEBHOOK_SECRET: SECRET, TELEGRAM_BOT_USERNAME: 'MsqTestBot' },
    { telegramTransport: tg },
  );
  own = app.owner.accountId;
  sara = app.owner.userId;
  const boss = await seedAccount(app.pg, 'Boss', 'boss@example.test');
  team = await seedOrganization(app.pg, boss.userId, 'Alpha Co', 'active');
  ali = await seedMember(app.pg, team, 'ali@example.test');
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  for (const table of ['ops.rate_limit_bucket', 'public.task', 'public.channel_link', 'public.link_code']) {
    await app.db.query(`delete from ${table}`);
  }
  await app.db.query(`delete from public.unlinked_contact`);
  await app.db.query(`delete from public.notification`);
  await join();
  await app.db.query(`update public.account set state = 'active' where id = any($1::uuid[])`, [[own, team]]);
  tg.reset();
});

describe('TC-540 Telegram with two places (FR-175, RULE-105)', () => {
  it('steps 1 and 2: the answers name the place; after Switch a message goes to the team only, and back', async () => {
    await link(own, sara, SARA_TG);
    expect(last().text).toMatch(/^Place: My account\n\nLinked to/);
    await say('note: first');
    expect(last().text).toMatch(/^Place: My account\n\n/);
    expect(buttons().map((b) => b.text)).toEqual(['Switch place']);
    const [first] = await app.db.query<{ id: string }>(`select id from public.channel_link`);

    await press(button('Switch place'));
    expect(last().text).toMatch(/^Place: Alpha Co\n\nYou are now in Alpha Co\./);
    await say('note: second');
    expect(last().text).toMatch(/^Place: Alpha Co\n\n/);
    expect(await notes()).toEqual(['own: first', 'team: second']);
    expect(await active()).toEqual([{ account_id: team, owner_user_id: sara }]);

    await press(button('Switch place'));
    await say('note: third');
    expect(await notes()).toEqual(['own: first', 'team: second', 'own: third']);
    // The earlier link goes on (same conversation), and no encrypted chat id of an ended link is left.
    expect(await app.db.query(`select id from public.channel_link where status = 'active'`)).toEqual([
      { id: first!.id },
    ]);
    expect(
      await app.db.query(
        `select 1 from public.channel_link where status = 'unlinked' and chat_secret_id is not null`,
      ),
    ).toHaveLength(0);
    // One security alert for each place, not one for every change.
    expect(await alerts()).toBe(2);
  });

  it('step 3: who left the team is offered the own account only, and goes on there', async () => {
    await link(own, sara, SARA_TG);
    await press(`sw:${own}:ask`);
    const old = button('Switch place');
    const removed = await asMember(app.pg, { accountId: team, userId: sara }, (tx) =>
      tx.query(`select * from app.end_membership($1, now())`, [sara]).catch((e: Error) => e),
    );
    expect(removed).not.toBeInstanceOf(Error);
    expect(await active()).toEqual([]);
    tg.reset();
    await press(old);
    expect(buttons().map((b) => b.text)).toEqual(['My account']);
    await say('note: lost?');
    expect(last().text).toContain('not available to you any more');
    expect(last().text).not.toContain('Alpha Co');
    expect(await notes()).toEqual([]);

    // The team cannot be reached with its id either.
    await press(`sw:${team}:go`);
    expect(await active()).toEqual([]);
    expect(buttons().map((b) => b.text)).toEqual(['My account']);
    await press(button('My account'));
    expect(last().text).toMatch(/^You are now in My account\./);
    expect(buttons()).toEqual([]);
    await say('note: here');
    expect(await notes()).toEqual(['own: here']);
  });

  it('step 4: a person with one place sees no name and no Switch; an old button changes nothing', async () => {
    await link(team, ali, ALI_TG);
    expect(last().text).toMatch(/^Linked to/);
    await say('note: mine', ALI_TG);
    expect(buttons()).toEqual([]);
    expect(last().text).not.toContain('Place:');
    for (const data of [`sw:${own}:go`, `sw:${own}:ask`]) await press(data, ALI_TG);
    expect(tg.sent.map((m) => m.text).join()).not.toContain('My account');
    expect(await active()).toEqual([{ account_id: team, owner_user_id: ali }]);
  });

  it('a stranger, and a person who unlinked, get no answer to a Switch button and no names', async () => {
    await press(`sw:${team}:go`, STRANGER_TG);
    expect(tg.sent).toEqual([]);

    await link(own, sara, SARA_TG);
    const [row] = await active();
    expect(row!.account_id).toBe(own);
    const [linkRow] = await app.db.query<{ id: string }>(`select id from public.channel_link`);
    await withAccountContext({ accountId: own, userId: sara, actor: 'member' }, () =>
      app.container.channels.unlink(own, linkRow!.id),
    );
    tg.reset();
    await press(`sw:${team}:go`);
    expect(tg.sent).toEqual([]);
    expect(await active()).toEqual([]);
    await say('hello');
    expect(last().text).toContain('This is a private assistant.');
    expect(buttons()).toEqual([]);
  });

  it('a closed place: Switch still works away from it, and not into it', async () => {
    await link(own, sara, SARA_TG);
    try {
      await endPlan(app);
      await say('note: x');
      expect(last().text).toMatch(/^Place: My account\n\nThe trial or plan/);
      await press(button('Switch place'));
      await say('note: team');
      expect(await notes()).toEqual(['team: team']);
      await press(button('Switch place')); // back into the closed one
      expect(last().text).toMatch(/^My account: The trial or plan .* You stay where you were\.$/);
      expect(await active()).toEqual([{ account_id: team, owner_user_id: sara }]);
    } finally {
      await givePlan(app);
    }
    await app.db.query(`update public.account set state = 'deactivated' where id = $1`, [team]);
    await say('note: y');
    expect(last().text).toBe('This account has been deactivated.');
    await press(button('My account'));
    await say('note: z');
    expect(await notes()).toEqual(['team: team', 'own: z']);
  });

  it('the database refuses to move the link of somebody else', async () => {
    await link(own, sara, SARA_TG);
    await expect(
      asMember(app.pg, { accountId: team, userId: ali }, (tx) =>
        tx.query(`select app.channel_leave_other_places($1, now())`, [String(SARA_TG)]),
      ),
    ).rejects.toThrow('NOT_FOUND');
    await expect(
      asMember(app.pg, { accountId: team, userId: ali }, (tx) =>
        tx.query(`select * from app.channel_places($1)`, [String(SARA_TG)]),
      ),
    ).rejects.toThrow(/permission denied/);
    expect(await active()).toEqual([{ account_id: own, owner_user_id: sara }]);
  });

  it('a button of a message from the other place does nothing there or here', async () => {
    await link(own, sara, SARA_TG);
    await say('remind me at 5 to call the bank');
    const pending = buttons().filter((b) => b.text !== 'Switch place');
    expect(pending.length).toBeGreaterThan(1);
    await press(button('Switch place'));
    for (const b of pending) await press(b.data);
    expect(await app.db.query(`select 1 from public.reminder`)).toHaveLength(0);
  });

  it('Arabic, and a limit on changes', async () => {
    await app.db.query(`update public.owner_settings set ui_language = 'ar' where account_id = $1`, [team]);
    try {
      await link(own, sara, SARA_TG);
      await press(button('Switch place'));
      expect(last().text).toMatch(/^المكان: Alpha Co\n\nأنت الآن في Alpha Co\./);
      expect(buttons().map((b) => b.text)).toEqual(['تبديل المكان']);
    } finally {
      await app.db.query(`update public.owner_settings set ui_language = 'en' where account_id = $1`, [team]);
    }
    for (let i = 0; i < 20; i++) await press(`sw:${team}:go`);
    expect(last().text).toBe('Too many changes. Please try again in a few minutes.');
  });
});

describe('DEF-042 every member of a team links the own Telegram', () => {
  it('two members of one team are linked at the same time, each to the own chat', async () => {
    await link(team, ali, ALI_TG);
    await link(team, sara, SARA_TG);
    expect(await active()).toEqual([
      { account_id: team, owner_user_id: sara },
      { account_id: team, owner_user_id: ali },
    ]);
  });
});
