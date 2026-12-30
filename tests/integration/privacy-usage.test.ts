import { createHash, randomUUID } from 'node:crypto';

import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listActivity } from '@/app/api/v1/activity-log/route';
import { GET as listAgents } from '@/app/api/v1/agents/route';
import { POST as createConnection } from '@/app/api/v1/ai/connections/route';
import { POST as linkCodes } from '@/app/api/v1/channels/telegram/link-codes/route';
import { POST as telegramWebhook } from '@/app/api/v1/channels/telegram/webhook/route';
import { POST as acknowledgeTransfer } from '@/app/api/v1/privacy/data-transfer-acknowledgements/route';
import { POST as deleteEverything } from '@/app/api/v1/privacy/delete-everything/route';
import { GET as getExport } from '@/app/api/v1/privacy/exports/[exportId]/route';
import { POST as requestExport } from '@/app/api/v1/privacy/exports/route';
import { POST as createReminder } from '@/app/api/v1/reminders/route';
import { setContainerForTests } from '@/app/_server/container';
import {
  ALWAYS_CLEARED,
  CLEARED_BY_JOB_KIND,
  DELETE_CATEGORIES,
  EXPORT_EXCLUDED,
  EXPORT_MAX_BYTES,
  EXPORT_SECTIONS,
  KEPT_AFTER_DELETE,
  NEVER_REMOVED,
  PURGE_ORDER,
  type DataRightsDeps,
} from '@/modules/privacy';

import { fakeKey } from '../support/fake-keys';
import { FakeTelegramTransport } from '../support/fake-telegram';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, reauth, signInOwner, type TestApp } from './support/app';
import { json, resetSlice7, tickAt } from './support/slice7';
import {
  KNOWN_APP_KEY,
  KNOWN_CHAT_ID,
  KNOWN_KEY,
  KNOWN_TELEGRAM_USER,
  accountTables,
  countRows,
  seedEveryArea,
} from './support/slice9';

/**
 * Slice 9 privacy: US-055 export (API-102, API-103; TC-169, TC-170), US-056 delete everything (API-104;
 * TC-171, TC-172, TC-173), US-057 activity log (API-105). The real container on PGlite, fake R2 in memory.
 */

const DAY = 86_400_000;

type ExportBody = {
  id: string;
  status: string;
  requestedAt: string;
  readyAt: string | null;
  downloadUrl: string | null;
  expiresAt: string | null;
};

describe('US-055 export all my data (API-102, API-103)', () => {
  let app: TestApp;
  let cookie: string;

  beforeAll(async () => {
    app = await createTestApp();
    cookie = await signInOwner(app);
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    setContainerForTests(app.container);
    await app.db.query(`delete from public.export_job`);
    await app.db.query(`delete from ops.rate_limit_bucket`);
    cookie = await signInOwner(app);
  });

  // API-102 needs a re-authentication (CR-007 D-2, TD-058); one token is reused while it is valid.
  let reauthToken: { token: string; cookie: string; at: number } | null = null;
  async function freshReauth(): Promise<string> {
    if (
      !reauthToken ||
      reauthToken.cookie !== cookie ||
      app.clock.now().getTime() - reauthToken.at > 4 * 60_000
    ) {
      reauthToken = { token: await reauth(app, cookie), cookie, at: app.clock.now().getTime() };
    }
    return reauthToken.token;
  }

  const post = async (key: string | null = randomUUID(), token?: string | null) => {
    const reauthHeader: Record<string, string> =
      token === null ? {} : { 'x-reauth-token': token ?? (await freshReauth()) };
    return call(
      requestExport,
      apiRequest('POST', '/privacy/exports', {
        cookie,
        headers: { ...(key ? { 'idempotency-key': key } : {}), ...reauthHeader },
      }),
    );
  };

  /** Seconds a download link is valid for, read from the (fake) presigned URL. */
  const linkSeconds = (url: string | null) => Number(new URL(url!).searchParams.get('X-Amz-Expires'));
  const get = (id: string) =>
    call(getExport, apiRequest('GET', `/privacy/exports/${id}`, { cookie }), { exportId: id });

  async function readyExport(): Promise<{ body: ExportBody; files: Record<string, Uint8Array> }> {
    const res = await post();
    expect(res.status).toBe(202);
    const created = await json<ExportBody>(res);
    expect(contractErrors('Export', created)).toEqual([]);
    expect(created).toMatchObject({ status: 'queued', downloadUrl: null, readyAt: null });
    await app.settle();
    const ready = await get(created.id);
    expect(ready.status).toBe(200);
    const body = await json<ExportBody>(ready);
    expect(contractErrors('Export', body)).toEqual([]);
    const [row] = await app.db.query<{ storage_key: string }>(
      `select storage_key from public.export_job where id = $1`,
      [created.id],
    );
    const zip = await app.store.get(row!.storage_key);
    return { body, files: unzipSync(zip!) };
  }

  it('US-055 TC-169 ready at once with every area; link valid 7 days, gone on day 8', async () => {
    await seedEveryArea(app);
    const { body, files } = await readyExport();
    expect(body.status).toBe('ready');
    expect(body.downloadUrl).toMatch(/^https:\/\/storage\.test\/exports\//);
    expect(new Date(body.expiresAt!).getTime() - new Date(body.readyAt!).getTime()).toBe(7 * DAY);
    // Ready within 24 hours (RULE-063): built by the job right after the request.
    expect(new Date(body.readyAt!).getTime() - new Date(body.requestedAt).getTime()).toBeLessThan(DAY);
    const sections = (name: string) => JSON.parse(strFromU8(files[name]!)) as Record<string, unknown[]>;
    expect(sections('threads.json').thread).toHaveLength(1);
    expect(sections('threads.json').message).toHaveLength(2);
    expect(sections('knowledge.json').kb_item).toHaveLength(1);
    expect(sections('documents.json').document).toHaveLength(2); // a chat attachment and a knowledge file (CR-009)
    expect(sections('documents.json').document_agent).toHaveLength(1);
    expect(sections('notes.json').note).toHaveLength(1);
    expect(sections('tasks.json').task).toEqual([expect.objectContaining({ assignee: 'Sara' })]);
    expect(sections('meetings.json').meeting).toHaveLength(1);
    expect(sections('meetings.json').mom).toHaveLength(1);
    expect(sections('settings.json').owner_settings).toEqual([expect.objectContaining({ ui_theme: 'dark' })]); // TC-243 FR-100
    // SEC-050: a deletion receipt is exported with its categories, without its internal storage prefixes.
    const receipts = sections('privacy.json').deletion_request as Record<string, unknown>[];
    expect(receipts.length).toBeGreaterThan(0);
    for (const r of receipts) {
      expect(r).toHaveProperty('categories');
      expect(r).not.toHaveProperty('sweep_prefixes');
    }
    // TC-252 RULE-081: the display name is in account.json; FR-103: the chosen colour is in agents.json.
    expect(sections('account.json').app_user).toEqual([expect.objectContaining({ display_name: 'Moaaz' })]);
    expect(sections('agents.json').agent).toContainEqual(
      expect.objectContaining({ slug: 'finance', colour: 'lime' }),
    );
    // Original files: the document, its extracted text, the meeting transcript and its kept audio.
    const paths = Object.keys(files);
    expect(paths.some((p) => /^files\/documents\/[^/]+\/contract\.pdf$/.test(p))).toBe(true);
    expect(paths.some((p) => /^files\/documents\/[^/]+\/policy\.pdf$/.test(p))).toBe(true);
    expect(paths.some((p) => p.endsWith('/extracted-text.txt'))).toBe(true);
    expect(paths.some((p) => /^files\/meetings\/[^/]+\/transcript\.txt$/.test(p))).toBe(true);
    expect(paths.some((p) => /^files\/meetings\/[^/]+\/audio\/00\.wav$/.test(p))).toBe(true);
    const manifest = JSON.parse(strFromU8(files['manifest.json']!)) as {
      missingFiles: number;
      files: number;
    };
    expect(manifest).toMatchObject({ missingFiles: 0, files: 5 });
    // CR-016 (RULE-087, TC-169 updated): readable copies and the index beside the JSON files; uploaded files unchanged.
    expect(paths).toContain('README.html');
    const readablePaths = paths.filter((p) => p.startsWith('readable/'));
    expect(readablePaths).toHaveLength(8);
    expect(readablePaths).toEqual(
      expect.arrayContaining([
        'readable/agent-memory.csv',
        'readable/reminders.csv',
        'readable/tasks.csv',
        'readable/usage.csv',
        expect.stringMatching(/^readable\/notes\/\d{4}-\d{2}-\d{2} Call the bank about the loan\.pdf$/),
        expect.stringMatching(/^readable\/meetings\/\d{4}-\d{2}-\d{2} Weekly sync\.pdf$/),
        'readable/reports/2026-11-20 Daily report.pdf',
        expect.stringMatching(/^readable\/chats\/\d{4}-\d{2}-\d{2} Contract questions\.pdf$/),
      ]),
    );

    // The owner is told; the request and the first download link are logged once (FR-067).
    const [notice] = await app.db.query<{ title: string; link: string }>(
      `select title, link from public.notification where dedupe_key = $1`,
      [`export_ready:${body.id}`],
    );
    expect(notice?.title).toBe('Your data export is ready');
    await get(body.id);
    const events = await app.db.query<{ event: string }>(
      `select event from public.activity_log where event in ('export_requested', 'export_downloaded') order by created_at`,
    );
    expect(events.map((e) => e.event)).toEqual(['export_requested', 'export_downloaded']);

    // Day 7: the link still works; day 8: 410 and the file is deleted.
    app.clock.advance(7 * DAY - 60_000);
    cookie = await signInOwner(app);
    expect((await get(body.id)).status).toBe(200);
    app.clock.advance(DAY);
    cookie = await signInOwner(app);
    const gone = await get(body.id);
    expect(gone.status).toBe(410);
    expect(((await gone.json()) as { code: string }).code).toBe('GONE');
    expect(
      [...app.store.objects.keys()].some((k) => k.startsWith('exports/') && k.endsWith(`${body.id}.zip`)),
    ).toBe(false);
  });

  it('US-055 TC-203 RULE-063 TD-058 an export needs a recent re-authentication; a refusal does not count', async () => {
    const exportsCount = async () =>
      (await app.db.query(`select 1 from public.export_job where account_id = $1`, [app.owner.accountId]))
        .length;
    const requestedEvents = async () =>
      (
        await app.db.query(
          `select 1 from public.activity_log where account_id = $1 and event = 'export_requested'`,
          [app.owner.accountId],
        )
      ).length;
    const eventsBefore = await requestedEvents();
    // Refused without a token, with a wrong one, and with one from another session: no export, no limit used.
    for (let i = 0; i < 4; i += 1) {
      const refused = await post(randomUUID(), null);
      expect(refused.status).toBe(403);
      expect(((await refused.json()) as { code: string }).code).toBe('REAUTH_REQUIRED');
    }
    expect((await post(randomUUID(), 'not-a-real-token')).status).toBe(403);
    const oldToken = await reauth(app, cookie);
    cookie = await signInOwner(app);
    expect((await post(randomUUID(), oldToken)).status).toBe(403);
    // Expired after 5 minutes.
    const token = await reauth(app, cookie);
    app.clock.minutes(5);
    expect((await post(randomUUID(), token)).status).toBe(403);
    expect(await exportsCount()).toBe(0);
    expect(await requestedEvents()).toBe(eventsBefore);

    // The 3 exports of the day are all still available after the refusals.
    for (let i = 0; i < 3; i += 1) {
      expect((await post()).status).toBe(202);
      await app.settle();
    }
    expect((await post()).status).toBe(429);
  });

  it('US-055 TC-204 RULE-063 TD-060 each download link is valid 15 minutes; a new one while the export exists', async () => {
    const { body } = await readyExport();
    expect(body.status).toBe('ready');
    expect(linkSeconds(body.downloadUrl)).toBe(15 * 60);
    // An hour later the old link has expired; asking again gives a new 15-minute link.
    app.clock.minutes(60);
    cookie = await signInOwner(app);
    const again = await json<ExportBody>(await get(body.id));
    expect(again.downloadUrl).not.toBe(body.downloadUrl);
    expect(linkSeconds(again.downloadUrl)).toBe(15 * 60);
    // Never beyond the export's own expiry (7 days after it was ready).
    app.clock.advance(7 * DAY - 60 * 60_000 - 10 * 60_000); // 10 minutes before expiresAt
    cookie = await signInOwner(app);
    const last = await json<ExportBody>(await get(body.id));
    expect(last.expiresAt).toBe(body.expiresAt);
    expect(linkSeconds(last.downloadUrl)).toBe(10 * 60);
    app.clock.minutes(10);
    cookie = await signInOwner(app);
    expect((await get(body.id)).status).toBe(410);
  });

  it('US-055 every data type is exported: each account table is in a section or excluded with a reason', async () => {
    const tables = await accountTables(app);
    const exported = Object.values(EXPORT_SECTIONS).flatMap((parts) => parts.map((p) => p.table));
    const excluded = Object.keys(EXPORT_EXCLUDED);
    expect(tables.filter((t) => !exported.includes(t) && !excluded.includes(t))).toEqual([]);
    expect(exported.filter((t) => excluded.includes(t))).toEqual([]);
    // With data in every area, every exported table has rows in the file, as many as in the database.
    await seedEveryArea(app);
    const { files } = await readyExport();
    const manifest = JSON.parse(strFromU8(files['manifest.json']!)) as { counts: Record<string, number> };
    for (const table of exported) {
      const name = table.split('.')[1]!;
      // At least one row each; at most what the database holds now (the export adds a notification and a log entry).
      expect(manifest.counts[name], table).toBeGreaterThan(0);
      expect(manifest.counts[name], table).toBeLessThanOrEqual(await countRows(app, table));
    }
  });

  it('US-055 TC-170 RULE-050 the export contains no API key and no channel credential', async () => {
    await seedEveryArea(app);
    const { files } = await readyExport();
    const text = Object.entries(files)
      .map(([, bytes]) => Buffer.from(bytes).toString('latin1'))
      .join('\n');
    const utf8 = Object.values(files)
      .map((bytes) => strFromU8(bytes, true))
      .join('\n');
    for (const secret of [
      KNOWN_KEY,
      'SECRETKEY',
      'sk-valid',
      KNOWN_APP_KEY,
      KNOWN_CHAT_ID,
      KNOWN_TELEGRAM_USER,
    ]) {
      expect(text.includes(secret), secret).toBe(false);
      expect(utf8.includes(secret), secret).toBe(false);
    }
    const settings = JSON.parse(strFromU8(files['settings.json']!)) as {
      ai_connection: Record<string, unknown>[];
      channel_link: Record<string, unknown>[];
    };
    expect(Object.keys(settings.ai_connection[0]!)).not.toContain('secret_id');
    expect(Object.keys(settings.ai_connection[0]!)).not.toContain('key_last4');
    expect(Object.keys(settings.channel_link[0]!)).not.toContain('chat_secret_id');
    expect(utf8).not.toContain('ciphertext');
  });

  it('RULE-063 one export at a time; a replayed request returns the same export; 3 per day', async () => {
    await app.db.query(`insert into public.export_job (account_id, status) values ($1, 'building')`, [
      app.owner.accountId,
    ]);
    const busy = await post();
    expect(busy.status).toBe(409);
    expect(((await busy.json()) as { code: string }).code).toBe('EXPORT_IN_PROGRESS');
    await app.db.query(`delete from public.export_job`);
    await app.db.query(`delete from ops.rate_limit_bucket`);

    const key = randomUUID();
    const first = await json<ExportBody>(await post(key));
    const replay = await json<ExportBody>(await post(key));
    expect(replay.id).toBe(first.id);
    await app.settle();
    expect((await post()).status).toBe(202);
    await app.settle();
    expect((await post()).status).toBe(202);
    await app.settle();
    const limited = await post();
    expect(limited.status).toBe(429);
    expect((await post(null)).status).toBe(400); // Idempotency-Key required
  });

  it('TD-046 RULE-063 an export over the size cap fails at once with a clear reason and alert', async () => {
    expect(EXPORT_MAX_BYTES).toBe(512 * 1024 * 1024);
    await seedEveryArea(app);
    const deps = (app.container.dataRights as unknown as { deps: DataRightsDeps }).deps;
    deps.exportMaxBytes = 1_000; // the seeded JSON and files are larger than this
    try {
      const created = await json<ExportBody>(await post());
      await app.settle();
      const [row] = await app.db.query<{ status: string; error_code: string; storage_key: string | null }>(
        `select status, error_code, storage_key from public.export_job where id = $1`,
        [created.id],
      );
      // Not retried: the same data would be too large again.
      expect(row).toEqual({ status: 'failed', error_code: 'EXPORT_TOO_LARGE', storage_key: null });
      const [alert] = await app.db.query<{ title: string; body: string }>(
        `select title, body from public.notification where dedupe_key = $1`,
        [`export_failed:${created.id}`],
      );
      expect(alert?.title).toBe('Your data export is too large to prepare');
      expect(alert?.body).toContain('512 MB');
      expect([...app.store.objects.keys()].some((k) => k.includes(created.id))).toBe(false);
    } finally {
      delete deps.exportMaxBytes;
    }
  });

  it('API-103 unknown export → 404; a failing build ends failed with an alert', async () => {
    expect((await get(randomUUID())).status).toBe(404);
    const original = app.store.put.bind(app.store);
    app.store.put = async () => {
      throw new Error('STORAGE_PUT_FAILED_500');
    };
    try {
      const created = await json<ExportBody>(await post());
      for (let i = 0; i < 4; i += 1) {
        await app.settle();
        app.clock.advance(61 * 60_000);
        await app.tick();
      }
      await app.settle();
      cookie = await signInOwner(app); // hours later: the session timed out
      expect((await json<ExportBody>(await get(created.id))).status).toBe('failed');
      const [alert] = await app.db.query<{ n: number }>(
        `select count(*)::int as n from public.notification where dedupe_key = $1`,
        [`export_failed:${created.id}`],
      );
      expect(alert!.n).toBe(1);
    } finally {
      app.store.put = original;
    }
  });
});

describe('US-056 delete everything (API-104)', () => {
  let app: TestApp;
  let cookie: string;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    setContainerForTests(app.container);
    await app.db.query(`delete from ops.rate_limit_bucket`);
    cookie = await signInOwner(app);
  });

  // CR-017 RULE-093: "Select all" sends the 13 categories; the full reset of RULE-062 (TC-172).
  const remove = (phrase: unknown, token: string | null, categories: unknown = [...DELETE_CATEGORIES]) =>
    call(
      deleteEverything,
      apiRequest('POST', '/privacy/delete-everything', {
        cookie,
        body: { confirmationPhrase: phrase, categories },
        headers: token ? { 'x-reauth-token': token } : {},
      }),
    );

  /** The session of the signed-in cookie (its token is stored as a SHA-256 hash). */
  async function sessionId(): Promise<string> {
    const token = decodeURIComponent(cookie.split('=')[1]!);
    const hash = createHash('sha256').update(token).digest('hex');
    const [row] = await app.db.query<{ id: string }>(
      `select id from ops.user_session where token_hash = $1`,
      [hash],
    );
    return row!.id;
  }

  it('US-056 TC-171 a wrong phrase deletes nothing; without re-authentication nothing either', async () => {
    await seedEveryArea(app);
    const before = await countRows(app, 'public.thread');
    const noToken = await remove('DELETE EVERYTHING', null);
    expect(noToken.status).toBe(403);
    expect(((await noToken.json()) as { code: string }).code).toBe('REAUTH_REQUIRED');
    const wrong = await remove('delete everything please', await reauth(app, cookie));
    expect(wrong.status).toBe(422);
    expect(((await wrong.json()) as { code: string }).code).toBe('DELETE_CONFIRMATION_MISMATCH');
    expect(await countRows(app, 'public.thread')).toBe(before);
    expect(await countRows(app, 'secure.secret')).toBeGreaterThan(0);
    const [account] = await app.db.query<{ status: string }>(`select status from public.account`);
    expect(account!.status).toBe('active');
  });

  it('US-056 TC-172 RULE-062 RULE-093 Select all: no owner data is left in any table with account_id, nor in storage; every session stays', async () => {
    await seedEveryArea(app);
    const tables = await accountTables(app);
    // Every table that can hold account data is known to the purge or to a documented list (EC-127, TC-348).
    const known = [...PURGE_ORDER, ...Object.keys(NEVER_REMOVED), ...ALWAYS_CLEARED, ...CLEARED_BY_JOB_KIND];
    expect(tables.filter((t) => !known.includes(t))).toEqual([]);
    // "Data in all areas": every table has rows before (so the check below means something).
    const empty: string[] = [];
    for (const t of tables) if ((await countRows(app, t)) === 0) empty.push(t);
    expect(empty).toEqual([]);
    expect(
      [...app.store.objects.keys()].filter((k) => k.includes(app.owner.accountId)).length,
    ).toBeGreaterThan(4);
    const current = await sessionId();

    const sessionsBefore = (
      await app.db.query<{ id: string }>(
        `select id from ops.user_session where account_id = $1 order by id`,
        [app.owner.accountId],
      )
    ).map((r) => r.id);
    expect(sessionsBefore).toContain(current);
    expect(sessionsBefore.length).toBeGreaterThan(1);

    const res = await remove('DELETE EVERYTHING', await reauth(app, cookie));
    expect(res.status).toBe(202);
    const receipt = await json<{
      deletionId: string;
      requestedAt: string;
      backupsPurgeBy: string;
      categories: string[];
    }>(res);
    expect(contractErrors('DeletionReceipt', receipt)).toEqual([]);
    expect(receipt.categories).toEqual([...DELETE_CATEGORIES]);
    expect(new Date(receipt.backupsPurgeBy).getTime() - new Date(receipt.requestedAt).getTime()).toBe(
      30 * DAY,
    );
    await app.settle();

    const leftovers: string[] = [];
    for (const t of tables) {
      if ((KEPT_AFTER_DELETE as readonly string[]).includes(t)) continue;
      const n = await countRows(app, t);
      if (n > 0) leftovers.push(`${t}: ${n}`);
    }
    expect(leftovers).toEqual([]);

    // What stays is a new owner's defaults, the receipts, the sign-in data and every session (CR-017 Q-22).
    const a = app.owner.accountId;
    expect(await countRows(app, 'public.app_user')).toBe(1);
    expect(
      (
        await app.db.query<{ id: string }>(
          `select id from ops.user_session where account_id = $1 order by id`,
          [a],
        )
      ).map((r) => r.id),
    ).toEqual(sessionsBefore);
    expect(await countRows(app, 'ops.auth_challenge')).toBeGreaterThan(0);
    expect(await countRows(app, 'ops.auth_email_code')).toBeGreaterThan(0);
    const agents = await app.db.query<{ enabled: boolean; colour: string | null; model_id: string | null }>(
      `select enabled, colour, model_id from public.agent where account_id = $1`,
      [a],
    );
    // RULE-146: the agents of the platform and the choices stay, with the settings of a new owner.
    expect(agents).toHaveLength(9);
    expect(agents.every((g) => g.enabled && g.colour === null && g.model_id === null)).toBe(true);
    const [settings] = await app.db.query<Record<string, unknown>>(
      `select time_zone, budget_unit, light_model_id, telegram_expert_access, retention_days, ui_theme
       from public.owner_settings where account_id = $1`,
      [a],
    );
    expect(settings).toEqual({
      time_zone: 'Asia/Riyadh',
      budget_unit: null,
      light_model_id: null,
      telegram_expert_access: false,
      retention_days: 365,
      ui_theme: 'auto', // CR-011 TC-243: reset with the other settings
    });
    // TC-252 RULE-081: "Delete everything" clears the display name; FR-103: built-in agents come back automatic.
    expect(
      await app.db.query(`select display_name from public.app_user where id = $1`, [app.owner.userId]),
    ).toEqual([{ display_name: null }]);
    expect(
      await app.db.query(`select slug from public.agent where account_id = $1 and colour is not null`, [a]),
    ).toEqual([]);
    expect(await countRows(app, 'public.notification_preference')).toBe(4);
    expect(
      await app.db.query(`select event, metadata from public.activity_log where account_id = $1`, [a]),
    ).toEqual([
      { event: 'delete_everything', metadata: { categories: DELETE_CATEGORIES.join(','), count: 13 } },
    ]);
    // TC-173: the queued reminder job is cancelled (kept as a cancelled row, ids only); nothing else is queued.
    expect(
      await app.db.query(`select kind, status from ops.job where account_id = $1 order by kind`, [a]),
    ).toEqual([
      { kind: 'privacy.delete_everything', status: 'succeeded' },
      { kind: 'reminder.fire', status: 'cancelled' },
    ]);
    const [request] = await app.db.query<{ id: string; completed_at: Date | null; categories: string[] }>(
      `select id, completed_at, categories from public.deletion_request where account_id = $1
       order by requested_at desc limit 1`,
      [a],
    );
    expect(request!.id).toBe(receipt.deletionId);
    expect(request!.categories).toEqual([...DELETE_CATEGORIES]);
    expect(request!.completed_at).not.toBeNull();
    // Storage: nothing under any of the account's prefixes.
    expect([...app.store.objects.keys()].filter((k) => k.includes(a))).toEqual([]);
    const [account] = await app.db.query<{ status: string }>(
      `select status from public.account where id = $1`,
      [a],
    );
    expect(account!.status).toBe('active');

    // The owner stays signed in and finds an empty account with its agents: they belong to the platform (RULE-114).
    const list = await call(listAgents, apiRequest('GET', '/agents', { cookie }));
    expect(list.status).toBe(200);
    expect(((await list.json()) as unknown[]).length).toBe(9);
  });

  it('US-056 TC-173 EC-036 a reminder due in 5 minutes and a tracking task in 1 hour are never sent', async () => {
    await resetSlice7(app);
    await app.db.query(`update public.notification_preference set enabled = true where type = 'reminder'`);
    const start = app.clock.now();
    const reminder = await call(
      createReminder,
      apiRequest('POST', '/reminders', {
        cookie,
        body: { text: 'Pay the rent', dueAt: new Date(start.getTime() + 5 * 60_000).toISOString() },
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(reminder.status).toBe(201);
    const [legal] = await app.db.query<{ id: string }>(`select id from public.agent where slug = 'legal'`);
    await app.db.query(
      `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time, next_run_at)
       values ($1, $2, 'SAMA circulars', 'daily', '08:00', $3)`,
      [app.owner.accountId, legal!.id, new Date(start.getTime() + 3600_000)],
    );
    expect(await countRows(app, 'ops.job')).toBeGreaterThan(0);

    const res = await remove('احذف كل شيء', await reauth(app, cookie)); // the Arabic phrase works too
    expect(res.status).toBe(202);
    await app.settle();
    app.email.reset();
    app.telegram.reset();
    for (const minutes of [5, 16, 61, 120]) {
      await tickAt(app, new Date(start.getTime() + minutes * 60_000));
    }
    expect(await countRows(app, 'public.notification')).toBe(0);
    expect(await countRows(app, 'public.task_run')).toBe(0);
    expect(app.email.sent).toEqual([]);
    expect(app.telegram.sent).toEqual([]);
  });

  it('TD-050 DEF-007 RULE-062 a job still running during the deletion leaves no file and no row behind', async () => {
    await seedEveryArea(app);
    const a = app.owner.accountId;
    const start = app.clock.now();
    // An export that was claimed a minute ago and is still building (its lock ends 5 minutes from now).
    await app.db.query(
      `insert into ops.job (account_id, kind, payload, run_at, status, lock_token, locked_until, attempts)
       values ($1, 'privacy.export', '{}'::jsonb, $2, 'running', gen_random_uuid(), $3, 1)`,
      [a, new Date(start.getTime() - 60_000), new Date(start.getTime() + 5 * 60_000)],
    );

    const res = await remove('DELETE EVERYTHING', await reauth(app, cookie));
    expect(res.status).toBe(202);
    await app.settle();

    // The deletion waits for the running job: storage is not swept yet and the account stays `deleting`.
    const status = async () =>
      (await app.db.query<{ status: string }>(`select status from public.account where id = $1`, [a]))[0]!
        .status;
    expect(await status()).toBe('deleting');
    const [job] = await app.db.query<{ status: string; run_at: Date }>(
      `select status, run_at from ops.job where account_id = $1 and kind = 'privacy.delete_everything'`,
      [a],
    );
    expect(job!.status).toBe('queued');
    expect(new Date(job!.run_at).getTime()).toBe(start.getTime() + 5 * 60_000);

    // Meanwhile the old job finishes its work: its stored file is written, its rows are refused.
    await app.store.put(`exports/${a}/late-export.zip`, 'every owner record', 'application/zip');
    await expect(
      app.db.query(
        `insert into public.notification (account_id, type, title) values ($1, 'system_alert', 'Export ready')`,
        [a],
      ),
    ).rejects.toThrow(/ACCOUNT_DELETING/);
    await expect(
      app.db.query(
        `insert into public.daily_report (account_id, report_date, kind, covers_from, covers_to, ai_used, content, language)
         values ($1, date '2026-11-21', 'scheduled', $2, $2, true, 'summary of the purged conversations', 'en')`,
        [a, start],
      ),
    ).rejects.toThrow(/ACCOUNT_DELETING/);

    // After the lock has ended, the deletion job sweeps storage (the late file too) and reopens the account.
    await tickAt(app, new Date(start.getTime() + 6 * 60_000));
    expect([...app.store.objects.keys()].filter((k) => k.includes(a))).toEqual([]);
    expect(await status()).toBe('active');
    const [request] = await app.db.query<{ completed_at: Date | null }>(
      `select completed_at from public.deletion_request where account_id = $1 order by requested_at desc limit 1`,
      [a],
    );
    expect(request!.completed_at).not.toBeNull();
    expect(await countRows(app, 'public.notification')).toBe(0);
    expect(await countRows(app, 'public.daily_report')).toBe(0);
  });
  it('TD-047 RULE-062 storage down for every attempt: the nightly sweep deletes the old files, never newer ones', async () => {
    const a = app.owner.accountId;
    const oldKey = `documents/${a}/before-deletion/contract.pdf`;
    await app.store.put(oldKey, 'old owner file', 'application/pdf');
    app.clock.minutes(1);
    const realList = app.store.list.bind(app.store);
    app.store.list = async () => {
      throw new Error('STORAGE_LIST_FAILED_503');
    };
    let newKey = '';
    try {
      expect((await remove('DELETE EVERYTHING', await reauth(app, cookie))).status).toBe(202);
      await app.settle();
      for (let i = 0; i < 12; i++) {
        app.clock.minutes(31);
        await app.tick();
      }
      // All 10 attempts failed: the account is usable again (OQ-14), the receipt incomplete, the file still there.
      const [account] = await app.db.query<{ status: string }>(
        `select status from public.account where id = $1`,
        [a],
      );
      expect(account!.status).toBe('active');
      const pending = async () =>
        (
          await app.db.query<{ completed_at: Date | null }>(
            `select completed_at from public.deletion_request where account_id = $1 order by requested_at desc limit 1`,
            [a],
          )
        )[0]!.completed_at;
      expect(await pending()).toBeNull();
      expect(app.store.objects.has(oldKey)).toBe(true);

      // The owner starts again and stores a new file; then storage works again and the nightly job runs.
      app.clock.minutes(10);
      newKey = `documents/${a}/after-deletion/new.pdf`;
      await app.store.put(newKey, 'new owner file', 'application/pdf');
      app.store.list = realList;
      app.clock.minutes(60);
      expect((await app.container.retention.nightly(a)).failed).toEqual([]);
      expect(app.store.objects.has(oldKey)).toBe(false);
      expect(app.store.objects.has(newKey)).toBe(true);
      expect(await pending()).not.toBeNull();
      // Done once: the next night leaves the new file alone.
      await app.container.retention.nightly(a);
      expect(app.store.objects.has(newKey)).toBe(true);
    } finally {
      app.store.list = realList;
      if (newKey) await app.store.delete(newKey);
    }
  });
});

describe('US-057 security activity log (API-105)', () => {
  let app: TestApp;
  let cookie: string;

  const tg = new FakeTelegramTransport();
  const WEBHOOK_SECRET = 'tg-webhook-secret-test-only';

  beforeAll(async () => {
    app = await createTestApp(
      { TELEGRAM_WEBHOOK_SECRET: WEBHOOK_SECRET, TELEGRAM_BOT_USERNAME: 'MsqTestBot' },
      { telegramTransport: tg },
    );
  });
  afterAll(async () => app.close());
  beforeEach(() => setContainerForTests(app.container));

  it('US-057 TC-174 TD-048 sign-in, key change and Telegram link through the real flows, newest first, no content', async () => {
    cookie = await signInOwner(app);
    app.clock.minutes(1);
    // TD-048: the key is added through API-015 (re-authentication, provider test) …
    await call(
      acknowledgeTransfer,
      apiRequest('POST', '/privacy/data-transfer-acknowledgements', {
        cookie,
        body: { provider: 'openai', noticeVersion: 2 },
      }),
    );
    const key = await call(
      createConnection,
      apiRequest('POST', '/ai/connections', {
        cookie,
        body: {
          purpose: 'chat',
          role: 'primary',
          provider: 'openai',
          label: 'Main',
          apiKey: fakeKey('tc174', 'a9F2'),
        },
        headers: { 'x-reauth-token': await reauth(app, cookie), 'idempotency-key': randomUUID() },
      }),
    );
    expect(key.status).toBe(201);
    app.clock.minutes(1);
    // … and Telegram is linked with a code (API-098) and /start <code> on the webhook (API-100).
    const codeRes = await call(
      linkCodes,
      apiRequest('POST', '/channels/telegram/link-codes', {
        cookie,
        headers: { 'x-reauth-token': await reauth(app, cookie) },
      }),
    );
    expect(codeRes.status).toBe(201);
    const { code } = await json<{ code: string }>(codeRes);
    const hook = await call(
      telegramWebhook,
      apiRequest('POST', '/channels/telegram/webhook', {
        csrf: false,
        headers: { 'x-telegram-bot-api-secret-token': WEBHOOK_SECRET },
        body: {
          update_id: 1,
          message: {
            message_id: 1,
            from: { id: 555_174, is_bot: false, first_name: 'Owner', language_code: 'en' },
            chat: { id: 555_174, type: 'private' },
            text: `/start ${code}`,
          },
        },
      }),
    );
    expect(hook.status).toBe(200);
    await app.settle();
    // Content must never reach the log, even if a caller passed nested data.
    await app.db.query(
      `insert into public.activity_log (account_id, event, metadata, created_at)
       values ($1, 'settings_changed', '{"fields": "timeZone", "nested": {"text": "secret content"}}', $2)`,
      [app.owner.accountId, new Date(app.clock.now().getTime() - 10 * 60_000)],
    );
    const res = await call(listActivity, apiRequest('GET', '/activity-log?limit=3', { cookie }));
    expect(res.status).toBe(200);
    const page = await json<{
      items: { event: string; createdAt: string; metadata: object }[];
      nextCursor: string | null;
    }>(res);
    for (const item of page.items) expect(contractErrors('ActivityLogEntry', item)).toEqual([]);
    expect(page.items.map((i) => i.event)).toEqual(['channel_linked', 'key_added', 'sign_in']);
    expect(page.items.every((i) => !Number.isNaN(Date.parse(i.createdAt)))).toBe(true);
    expect(page.nextCursor).not.toBeNull();
    const next = await json<{ items: { event: string; metadata: Record<string, unknown> }[] }>(
      await call(
        listActivity,
        apiRequest('GET', `/activity-log?limit=3&cursor=${page.nextCursor}`, { cookie }),
      ),
    );
    const changed = next.items.find((i) => i.event === 'settings_changed');
    expect(changed?.metadata).toEqual({ fields: 'timeZone' });
    expect(JSON.stringify(next)).not.toContain('secret content');
    const bad = await call(listActivity, apiRequest('GET', '/activity-log?cursor=nope', { cookie }));
    expect(bad.status).toBe(400);
  });
});
