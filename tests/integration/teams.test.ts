import { unzipSync, strFromU8 } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DELETE as unlinkRoute } from '@/app/api/v1/channels/[linkId]/route';
import { GET as listChannels } from '@/app/api/v1/channels/route';
import { POST as linkCodes } from '@/app/api/v1/channels/teams/link-codes/route';
import { GET as packageRoute } from '@/app/api/v1/channels/teams/package/route';
import { POST as webhook } from '@/app/api/v1/channels/teams/webhook/route';
import { POST as createReminder } from '@/app/api/v1/reminders/route';

import { SERVICE_URL, TEAMS_APP, teamsActivity, type TokenOptions } from '../support/fake-bot-service';
import { FakeTelegramTransport } from '../support/fake-telegram';
import { teamsBot as bot } from '../support/fake-upstream';
import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, reauth, signInOwner, type TestApp } from './support/app';
import { connectAi, json, postJson, resetSlice7, tickAt } from './support/slice7';

/**
 * CR-036 (US-171, US-172; ADR-050): Microsoft Teams through the real routes, the real check of the signature, the real client
 * and transport, and the real services, against a test double of Microsoft's bot service. No Microsoft account and no network.
 */
describe('Microsoft Teams channel', () => {
  let app: TestApp;
  let cookie: string;
  let nextId = 0;

  beforeAll(async () => {
    app = await createTestApp(TEAMS_APP, { telegramTransport: new FakeTelegramTransport() });
  });
  afterAll(async () => app.close());

  const teamsSwitch = (open: boolean) =>
    app.db.query(`update platform.setting set teams_channel = $1`, [open]);
  const experts = (on: boolean) =>
    app.db.query(`update public.owner_settings set teams_expert_access = $1`, [on]);

  beforeEach(async () => {
    await resetSlice7(app);
    for (const table of [
      'ops.channel_inbound',
      'ops.channel_action',
      'public.link_code',
      'public.note',
      'public.task',
    ])
      await app.db.query(`delete from ${table}`);
    await app.db.query(`delete from public.unlinked_contact`);
    await app.db.query(`update public.owner_settings set ui_language = 'en'`);
    await experts(true);
    await teamsSwitch(true);
    await app.db.query(
      `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 2)
       on conflict do nothing`,
      [app.owner.accountId],
    );
    bot.reset();
    app.models.reset();
    cookie = await signInOwner(app);
  });

  async function hook(body: Record<string, unknown>, token: Partial<TokenOptions> | null = {}) {
    const headers: Record<string, string> = {};
    if (token) headers.authorization = `Bearer ${await bot.token({ now: app.clock.now(), ...token })}`;
    const res = await call(
      webhook,
      apiRequest('POST', '/channels/teams/webhook', { body, csrf: false, headers }),
    );
    await app.settle();
    return res;
  }
  type Values = Partial<Parameters<typeof teamsActivity>[0]>;
  const activity = (values: Values) =>
    teamsActivity({ at: app.clock.now(), id: `in-${++nextId}`, ...values });
  const say = (text: string, values: Values = {}) => hook(activity({ text, ...values }));
  const press = (msq: string, replyToId: string) => hook(activity({ value: { msq }, replyToId }));
  const links = async () =>
    json<{ id: string; channel: string; status: string; blocked: boolean; displayName: string }[]>(
      await call(listChannels, apiRequest('GET', '/channels', { cookie })),
    );
  const askCode = async () =>
    call(
      linkCodes,
      apiRequest('POST', '/channels/teams/link-codes', {
        cookie,
        headers: { 'x-reauth-token': await reauth(app, cookie) },
      }),
    );
  async function newCode(): Promise<{ code: string; deepLink: string }> {
    const res = await askCode();
    expect(res.status).toBe(201);
    return json(res);
  }
  async function linkOwner(): Promise<void> {
    await say((await newCode()).code);
    expect(await links()).toHaveLength(1);
    app.clock.advance(2000);
    bot.reset();
  }
  const count = async (sql: string) => (await app.db.query(sql)).length;

  describe('US-171 linking', () => {
    it('TC-572 RULE-042 a new code sent alone links the chat, once, with a security notice', async () => {
      const code = await newCode();
      expect(contractErrors('LinkCode', code)).toEqual([]);
      expect(code.deepLink).toBe(`https://teams.microsoft.com/l/chat/0/0?users=28:${TEAMS_APP.TEAMS_APP_ID}`);
      const before = await count(
        `select 1 from public.notification where title = 'Microsoft Teams linked to your account'`,
      );
      await say(code.code);
      expect(bot.texts).toEqual(['Linked to MoaazTech Squad. Write help to see what I can do.']);
      const [link] = await links();
      expect(link).toMatchObject({
        channel: 'teams',
        status: 'active',
        blocked: false,
        displayName: 'Test Person',
      });
      expect(contractErrorsForArray('ChannelLink', await links())).toEqual([]);
      expect(
        await count(
          `select 1 from public.notification where title = 'Microsoft Teams linked to your account'`,
        ),
      ).toBe(before + 1);
      // Nothing about the person or the chat is kept in the clear.
      const [row] = await app.db.query<{ all: string }>(
        `select row_to_json(l)::text as all from public.channel_link l`,
      );
      expect(row!.all).not.toMatch(/29:moaaz|a:chat|company-1/);
      await say(code.code, { person: 'other' });
      expect(await links()).toHaveLength(1);
      expect(bot.texts.at(-1)).toContain('expired or was already used');
    });

    it('TC-572 EC-354 wrong codes get at most 3 answers, a stranger one fixed text a day', async () => {
      for (let i = 0; i < 5; i++) {
        await say('ZZZZZZZZ', { person: 'guess' });
        app.clock.advance(1500);
      }
      expect(bot.texts).toHaveLength(3);
      bot.reset();
      for (let i = 0; i < 5; i++) await say('hello', { person: 'stranger' });
      expect(bot.texts).toHaveLength(1);
      expect(bot.texts[0]).toContain('This is a private assistant.');
      expect(app.models.calls).toHaveLength(0);
      expect(await count(`select 1 from ops.channel_inbound`)).toBe(0);
    });

    it('TC-572 EC-353 the same account id in another company is another person', async () => {
      await linkOwner();
      await say('note: mine');
      await say('note: not mine', { tenant: 'company-2' });
      const notes = await app.db.query<{ title: string; created_via: string }>(
        `select title, created_via from public.task`,
      );
      expect(notes).toEqual([{ title: 'mine', created_via: 'teams' }]);
    });

    it('TC-572 RULE-042 a new code needs a fresh confirmation; after unlinking nothing is processed', async () => {
      const plain = apiRequest('POST', '/channels/teams/link-codes', { cookie });
      expect((await call(linkCodes, plain)).status).toBe(403);
      await linkOwner();
      const [link] = await links();
      const res = await call(
        unlinkRoute,
        apiRequest('DELETE', `/channels/${link!.id}`, {
          cookie,
          headers: { 'x-reauth-token': await reauth(app, cookie) },
        }),
        { linkId: link!.id },
      );
      expect(res.status).toBe(204);
      await say('note: too late');
      expect(await count(`select 1 from public.task`)).toBe(0);
    });

    it('RULE-173 while Teams is closed there is no code, no package and no answer', async () => {
      await linkOwner();
      const getPackage = () => call(packageRoute, apiRequest('GET', '/channels/teams/package', { cookie }));
      const zip = await getPackage();
      expect(zip.headers.get('content-type')).toBe('application/zip');
      const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
      expect(Object.keys(files).sort()).toEqual(['color.png', 'manifest.json', 'outline.png']);
      expect(strFromU8(files['manifest.json']!)).not.toContain(TEAMS_APP.TEAMS_APP_SECRET);
      await teamsSwitch(false);
      expect((await askCode()).status).toBe(503);
      expect((await getPackage()).status).toBe(503);
      expect((await say('note: closed')).status).toBe(200);
      expect(await count(`select 1 from public.task`)).toBe(0);
      expect(bot.calls).toHaveLength(0);
      await teamsSwitch(true);
      const [link] = await links();
      expect(link!.status).toBe('active'); // opened again: goes on
    });
  });

  describe('TC-573 SEC-105 who calls the webhook', () => {
    it('refuses everything that Microsoft did not sign for us, stores nothing and calls nobody', async () => {
      const stored = () => count(`select 1 from public.inbound_event`);
      const before = await stored();
      const calls = app.upstreamCalls.length;
      expect((await hook(activity({ text: 'x' }), null)).status).toBe(401);
      expect((await hook(activity({ text: 'x' }), { foreignKey: true })).status).toBe(401);
      expect((await hook(activity({ text: 'x' }), { issuer: 'https://evil.test' })).status).toBe(401);
      expect((await hook(activity({ text: 'x' }), { audience: 'another-app' })).status).toBe(401);
      expect((await hook(activity({ text: 'x' }), { expiresIn: -400 })).status).toBe(401);
      // A signed address that is not the one of the message, and one that is not Microsoft's.
      const evil = 'https://evil.test/';
      expect((await say('x', { serviceUrl: evil })).status).toBe(401);
      expect((await hook(activity({ text: 'x', serviceUrl: evil }), { serviceUrl: evil })).status).toBe(401);
      expect(await stored()).toBe(before);
      expect(app.upstreamCalls.slice(calls).filter((c) => !c.url.includes('/.well-known/keys'))).toEqual([]);
    });

    it('acknowledges and ignores what it cannot read', async () => {
      expect((await hook({ nothing: true })).status).toBe(200);
      expect((await say('A'.repeat(300 * 1024))).status).toBe(200);
      expect(bot.calls).toHaveLength(0);
    });
  });

  describe('US-172 TC-574 chat, commands and reminders', () => {
    beforeEach(async () => linkOwner());

    it('an expert answers with the mark for AI and a link to report it; one key is used for all messages', async () => {
      await connectAi(app);
      app.models.use({ chunks: ['## Cash\n- **in** and out'] });
      await say('@Finance what is a cash flow?');
      expect(bot.texts).toHaveLength(1);
      expect(bot.texts[0]).toContain('**Finance**');
      expect(bot.texts[0]).toContain('**Cash**<br>• **in** and out');
      expect(bot.texts[0]).toContain('[Report this answer](https://msq.test/en/privacy)');
      expect(bot.calls[0]!.body.entities![0]!.additionalType).toEqual(['AIGeneratedContent']);
      expect(bot.calls[0]!.url.startsWith(SERVICE_URL)).toBe(true);
      expect(bot.calls[0]!.authorization).toMatch(/^Bearer app-key-/);
      const channels = await app.db.query(`select 1 from public.message where channel = 'teams'`);
      expect(channels.length).toBeGreaterThan(0);
    });

    it('RULE-043 with the switch for experts off they are redirected to the app', async () => {
      await connectAi(app);
      await experts(false);
      await say('@Finance what is a cash flow?');
      expect(bot.texts[0]).toContain('Expert questions are answered in the web app');
      expect(app.models.calls).toHaveLength(0);
    });

    it('RULE-045 a very long answer is a summary with a link; one of 10,000 characters is sent whole', async () => {
      await connectAi(app);
      app.models.use({ chunks: [`${'Long line of text. '.repeat(520)}END`] });
      await say('@Finance explain');
      expect(bot.texts[0]).toContain('END');
      app.clock.advance(2000);
      app.models.use((_target, request) => ({
        chunks: [
          request.system.includes('Summarise the answer below')
            ? 'Short summary.'
            : 'Long line of text. '.repeat(1400),
        ],
      }));
      await say('@Finance explain more');
      expect(bot.texts[1]!.length).toBeLessThan(3000);
      expect(bot.texts[1]).toContain('https://msq.test/en/chat/');
    });

    it('EC-355 the same message twice counts once; a message that comes 11 minutes late is not answered', async () => {
      const twice = activity({ text: 'note: once' });
      await hook(twice);
      await hook(twice);
      expect(await count(`select 1 from public.task`)).toBe(1);
      const late = new Date(app.clock.now().getTime() - 11 * 60_000);
      app.clock.advance(2000);
      await say('note: late', { at: late });
      expect(await count(`select 1 from public.task`)).toBe(1);
      expect(bot.texts.at(-1)).toBe(
        'This message arrived late, so it was not answered. Please send it again.',
      );
    });

    it('EC-354 in a group only the fixed sentence is answered', async () => {
      const conversation = { id: '19:group', conversationType: 'groupChat', tenantId: 'company-1' };
      await say('note: in a group', { conversation });
      await say('hello?', { conversation });
      expect(bot.texts).toHaveLength(1);
      expect(bot.texts[0]).toContain('works in the private chat only');
      expect(await count(`select 1 from public.task`)).toBe(0);
    });

    it('TC-593 RULE-191 what the Coordinator prepared has its buttons here, and a press saves it once', async () => {
      await linkOwner();
      await connectAi(app);
      const input = { action: 'add', title: 'Buy paper' };
      app.models.sequence([
        { toolCalls: [{ toolName: 'prepare_entry', input }] },
        { chunks: ['Please press Confirm.'] },
      ]);
      await say('please keep in mind that we need paper');
      const button = bot.buttons.find((b) => /^dc:.*:y$/u.test(b.data.msq))!;
      expect(bot.texts.join('\n')).toContain('Buy paper');
      expect(await count(`select 1 from public.task`)).toBe(0);
      app.clock.advance(2000);
      await press(button.data.msq, 'the-card');
      expect(bot.texts.at(-1)).toContain('Saved');
      app.clock.advance(2000);
      await press(button.data.msq, 'the-card');
      expect(bot.texts.at(-1)).toContain('This card is already saved.');
      expect(await count(`select 1 from public.task`)).toBe(1);
    });

    it('US-033 a reminder comes with buttons; a press works and takes the buttons away', async () => {
      const at = new Date(app.clock.now().getTime() + 5 * 60_000);
      await postJson(createReminder, '/reminders', cookie, {
        text: 'Pay rent',
        dueAt: at.toISOString(),
        channels: ['in_app', 'teams'],
      });
      await tickAt(app, at);
      expect(bot.texts.at(-1)).toContain('Pay rent');
      const done = bot.buttons.find((b) => b.data.msq.endsWith(':done'))!;
      const cardIndex = bot.calls.findLastIndex((c) => c.body.attachments);
      expect(cardIndex).toBeGreaterThanOrEqual(0);
      app.clock.advance(2000);
      await press(done.data.msq, 'the-card');
      expect(bot.calls.filter((c) => c.method === 'DELETE').map((c) => c.activityId)).toEqual(['the-card']);
      const [reminder] = await app.db.query<{ status: string }>(`select status from public.reminder`);
      expect(reminder!.status).toBe('done');
    });

    it('Arabic: the answer and the buttons are from right to left', async () => {
      await app.db.query(`update public.owner_settings set ui_language = 'ar'`);
      await say('ملاحظة: اشتر الورق');
      expect(await count(`select 1 from public.task`)).toBe(1);
      expect(bot.texts[0]).toMatch(/[\u0600-\u06FF]/);
    });
  });

  describe('RULE-044 TC-575 EC-352 Teams is blocked or gone', () => {
    const remind = async (text: string) => {
      const at = new Date(app.clock.now().getTime() + 5 * 60_000);
      await postJson(createReminder, '/reminders', cookie, {
        text,
        dueAt: at.toISOString(),
        channels: ['in_app', 'teams'],
      });
      return at;
    };
    const deliveries = () =>
      app.db.query<{ channel: string; status: string }>(
        `select d.channel, d.status from public.notification_delivery d
         join public.notification n on n.id = d.notification_id
         where n.source_type = 'reminder' order by d.channel`,
      );
    beforeEach(async () => linkOwner());

    it.each([403, 404])(
      '%i: the link is marked, e-mail is used, and a new message opens it again',
      async (status) => {
        const at = await remind('Pay rent');
        bot.fail(status);
        await tickAt(app, at);
        expect((await links())[0]!.blocked).toBe(true);
        expect((await deliveries()).find((d) => d.channel === 'teams')!.status).toBe('fallback_used');
        expect((await deliveries()).find((d) => d.channel === 'email')!.status).toBe('sent');
        app.clock.advance(2000);
        await say('note: back');
        expect((await links())[0]!.blocked).toBe(false);
      },
    );

    it('503 and a long 429 are tried again and get through', async () => {
      const at = await remind('Pay rent');
      bot.fail(503);
      await tickAt(app, at);
      expect((await deliveries()).find((d) => d.channel === 'teams')!.status).not.toBe('sent');
      bot.fail({ status: 429, retryAfter: 60 });
      app.clock.minutes(1);
      await app.tick();
      app.clock.minutes(5);
      await app.tick();
      expect((await deliveries()).find((d) => d.channel === 'teams')!.status).toBe('sent');
      expect(bot.texts.filter((x) => x.includes('Pay rent'))).toHaveLength(1);
      expect((await links())[0]!.blocked).toBe(false);
    });
  });
});
