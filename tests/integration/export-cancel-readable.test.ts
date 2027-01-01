import { randomUUID } from 'node:crypto';

import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listActivity } from '@/app/api/v1/activity-log/route';
import { POST as cancelExport } from '@/app/api/v1/privacy/exports/[exportId]/cancel/route';
import { GET as getExport } from '@/app/api/v1/privacy/exports/[exportId]/route';
import { POST as requestExport } from '@/app/api/v1/privacy/exports/route';
import { setContainerForTests } from '@/app/_server/container';
import { EXPORT_SECTIONS, type DataRightsDeps } from '@/modules/privacy';
import { buildExport } from '@/modules/privacy/export';
import { directionOf, prepareText, renderPdf, type PdfDocument } from '@/modules/privacy/export-pdf';
import { csvCell, toCsv, uniqueName } from '@/modules/privacy/export-readable';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, reauth, signInOwner, type TestApp } from './support/app';
import { json } from './support/slice7';
import { seedEveryArea } from './support/slice9';

/**
 * CR-016 Wave A slice A4: cancel a pending export (ENH-003, API-116, RULE-086, EC-099, EC-100; TC-307..TC-309) and
 * the readable copies of the export (ENH-004, RULE-087, EC-101, EC-102; TC-310..TC-313). The real container on
 * PGlite, fake R2 in memory, the real PDF writer. The manual parts (Excel opens the CSV, the owner reads a PDF)
 * are in the test cases; the proof file is described in docs/05-development/progress.md.
 */
const MIN = 60_000;

type ExportBody = { id: string; status: string; requestedAt: string; readyAt: string | null };

describe('US-094 cancel a pending data export (API-116)', () => {
  let app: TestApp;
  let cookie: string;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    setContainerForTests(app.container);
    await app.db.query(`delete from public.export_job`);
    await app.db.query(`delete from ops.rate_limit_bucket`);
    await app.db.query(`delete from public.notification`);
    cookie = await signInOwner(app);
  });

  const post = async () =>
    call(
      requestExport,
      apiRequest('POST', '/privacy/exports', {
        cookie,
        headers: { 'idempotency-key': randomUUID(), 'x-reauth-token': await reauth(app, cookie) },
      }),
    );
  const cancel = (id: string) =>
    call(cancelExport, apiRequest('POST', `/privacy/exports/${id}/cancel`, { cookie }), { exportId: id });
  const get = (id: string) =>
    call(getExport, apiRequest('GET', `/privacy/exports/${id}`, { cookie }), { exportId: id });
  const statusOf = async (id: string) =>
    (
      await app.db.query<{ status: string; storage_key: string | null }>(
        `select status, storage_key from public.export_job where id = $1`,
        [id],
      )
    )[0]!;
  /** A request whose job fails (the store is down): the export stays `building`, a retry is queued. */
  async function stuckExport(): Promise<string> {
    const original = app.store.put.bind(app.store);
    app.store.put = async () => {
      throw new Error('STORAGE_PUT_FAILED_500');
    };
    try {
      const created = await json<ExportBody>(await post());
      await app.settle();
      return created.id;
    } finally {
      app.store.put = original;
    }
  }

  it('US-094 TC-307 RULE-086 Cancel after 3 minutes: cancelled, no failed alert, retries stop, a new export starts at once', async () => {
    const id = await stuckExport();
    expect((await statusOf(id)).status).toBe('building');
    const [retry] = await app.db.query<{ status: string }>(
      `select status from ops.job where dedupe_key = $1`,
      [`export:${id}`],
    );
    expect(retry?.status).toBe('queued'); // the 1-minute retry waits in the queue
    // While it is pending the account cannot start another one.
    expect((await post()).status).toBe(409);

    app.clock.advance(4 * MIN);
    cookie = await signInOwner(app);
    const res = await cancel(id);
    expect(res.status).toBe(200);
    const body = await json<ExportBody>(res);
    expect(contractErrors('Export', body)).toEqual([]);
    expect(body).toMatchObject({ id, status: 'cancelled', readyAt: null });
    expect((await statusOf(id)).status).toBe('cancelled');

    // The retry never runs: the queued job is cancelled, a tick finds nothing for this export.
    const [job] = await app.db.query<{ status: string }>(`select status from ops.job where dedupe_key = $1`, [
      `export:${id}`,
    ]);
    expect(job?.status).toBe('cancelled');
    app.clock.advance(61 * MIN);
    cookie = await signInOwner(app);
    await app.tick();
    expect((await statusOf(id)).status).toBe('cancelled');
    // No "failed" alert (and no "ready" one), an activity entry.
    expect(
      await app.db.query(`select 1 from public.notification where dedupe_key in ($1, $2)`, [
        `export_failed:${id}`,
        `export_ready:${id}`,
      ]),
    ).toEqual([]);
    const log = await json<{ items: { event: string }[] }>(
      await call(listActivity, apiRequest('GET', '/activity-log?event=export_cancelled', { cookie })),
    );
    expect(log.items.map((e) => e.event)).toEqual(['export_cancelled']);
    // GET shows it as cancelled (no link), and "Request export" is free at once.
    expect(await json<ExportBody>(await get(id))).toMatchObject({ status: 'cancelled' });
    const fresh = await post();
    expect(fresh.status).toBe(202);
    await app.settle();
    cookie = await signInOwner(app);
    expect((await json<ExportBody>(await get((await json<ExportBody>(fresh)).id))).status).toBe('ready');
  });

  it('US-094 Q-7 RULE-086 a cancelled export still counts towards the 3 per day; cancelling needs no re-authentication', async () => {
    for (let i = 0; i < 3; i += 1) {
      const id = await stuckExport();
      app.clock.advance(4 * MIN);
      cookie = await signInOwner(app);
      expect((await cancel(id)).status).toBe(200); // no X-Reauth-Token sent
    }
    expect((await post()).status).toBe(429);
  });

  it('US-094 TC-308 RULE-086 EC-099 Cancel while the job stores the ZIP: the ZIP is deleted, a late run does nothing, the nightly clean-up removes strays', async () => {
    // The cancel lands between "ZIP built" and "marked ready": the job's own put triggers it.
    const original = app.store.put.bind(app.store);
    let cancelled: number | null = null;
    app.store.put = async (key, bytes, type) => {
      if (key.startsWith('exports/')) {
        app.clock.advance(4 * MIN);
        cancelled = (await cancel(key.split('/').pop()!.replace('.zip', ''))).status;
      }
      return original(key, bytes, type);
    };
    let id: string;
    try {
      id = (await json<ExportBody>(await post())).id;
      await app.settle();
    } finally {
      app.store.put = original;
    }
    expect(cancelled).toBe(200);
    const row = await statusOf(id);
    expect(row).toEqual({ status: 'cancelled', storage_key: null });
    expect([...app.store.objects.keys()].filter((k) => k.includes(id))).toEqual([]);
    expect(
      await app.db.query(`select 1 from public.notification where dedupe_key = $1`, [`export_ready:${id}`]),
    ).toEqual([]);

    // A late or repeated run of the job changes nothing and stores nothing.
    await app.container.dataRights.buildExport(app.owner.accountId, id, false);
    expect((await statusOf(id)).status).toBe('cancelled');
    expect([...app.store.objects.keys()].filter((k) => k.includes(id))).toEqual([]);

    // The job stopped right after storing (crash): a stray ZIP remains; the nightly clean-up removes it.
    const stray = `exports/${app.owner.accountId}/${id}.zip`;
    await app.store.put(stray, 'PK-STRAY', 'application/zip');
    await app.container.dataRights.expireExports(app.owner.accountId);
    expect(app.store.objects.has(stray)).toBe(false);
  });

  it('US-094 TC-308 EC-099 Cancel just after the export became ready: "not pending", the export stays ready', async () => {
    const created = await json<ExportBody>(await post());
    await app.settle();
    app.clock.advance(4 * MIN);
    cookie = await signInOwner(app);
    const refused = await cancel(created.id);
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { code: string }).code).toBe('CONFLICT');
    const row = await statusOf(created.id);
    expect(row.status).toBe('ready');
    expect(app.store.objects.has(row.storage_key!)).toBe(true);
  });

  it('US-094 TC-309 RULE-086 EC-100 only a pending export of at least 3 minutes can be cancelled', async () => {
    const a = app.owner.accountId;
    const now = () => app.clock.now();
    const insert = async (status: string, ageMs: number) =>
      (
        await app.db.query<{ id: string }>(
          `insert into public.export_job (account_id, status, created_at, updated_at) values ($1, $2, $3, $3) returning id`,
          [a, status, new Date(now().getTime() - ageMs)],
        )
      )[0]!.id;

    // Younger than 3 minutes: refused, nothing changes. At 3 minutes: allowed.
    const young = await insert('building', 2 * MIN + 59_000);
    expect((await cancel(young)).status).toBe(409);
    expect((await statusOf(young)).status).toBe('building');
    app.clock.advance(1_000);
    cookie = await signInOwner(app);
    expect((await cancel(young)).status).toBe(200);
    // Already cancelled: refused.
    expect((await cancel(young)).status).toBe(409);
    // Queued works like building.
    const queued = await insert('queued', 10 * MIN);
    expect((await cancel(queued)).status).toBe(200);

    // Not pending: refused, unchanged.
    for (const status of ['ready', 'failed', 'expired']) {
      const id = await insert(status, 10 * MIN);
      expect((await cancel(id)).status, status).toBe(409);
      expect((await statusOf(id)).status).toBe(status);
    }
    // Unknown export and a malformed id.
    expect((await cancel(randomUUID())).status).toBe(404);
    expect((await cancel('not-a-uuid')).status).toBe(400);
    // Another account's export is not found (the route is scoped to the signed-in account).
    expect(
      (await call(cancelExport, apiRequest('POST', `/privacy/exports/${young}/cancel`), { exportId: young }))
        .status,
    ).toBe(401);
  });
});

describe('US-095 readable copies in the export (RULE-087)', () => {
  let app: TestApp;
  const meta = (language: 'ar' | 'en' = 'en') => ({
    createdAt: new Date('2026-12-14T09:00:00Z'),
    timeZone: 'Asia/Riyadh',
    language,
  });
  const text = (files: Record<string, Uint8Array>, name: string) => strFromU8(files[name]!);
  const build = async (options?: Parameters<typeof buildExport>[5], maxBytes?: number) =>
    buildExport(app.db, app.store, app.owner.accountId, meta('en'), maxBytes, options);

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => app.close());
  beforeEach(async () => {
    setContainerForTests(app.container);
    await seedEveryArea(app);
    const a = app.owner.accountId;
    // Arabic, English and mixed items; a title that looks like a formula; the first conversation is dated by local time.
    const chat = async (content: string, createdAt: string, trashed = false) => {
      const id = randomUUID();
      await app.db.query(
        `insert into public.thread (id, account_id, created_at, trashed_at) values ($1, $2, $3, case when $4 then now() end)`,
        [id, a, createdAt, trashed],
      );
      await app.db.query(
        `insert into public.message (account_id, thread_id, author_type, content, created_at) values ($1, $2, 'owner', $3, $4)`,
        [a, id, content, createdAt],
      );
    };
    await chat('خطة الأسبوع\nاجتماع مع Ahmed في 2026-12-14', '2026-12-01T21:30:00Z');
    await chat('Plan: call the bank', '2026-12-01T10:00:00Z');
    await chat('Plan: call the bank', '2026-12-01T10:00:00Z');
    await chat('In the trash', '2026-12-01T10:00:00Z', true);
    await app.db.query(
      `insert into public.reminder (account_id, text, due_at, time_zone, advance_notices) values
         ($1, '=HYPERLINK("http://x")', '2026-12-20T07:00:00Z', 'Asia/Riyadh', '{15,60}'),
         ($1, 'دفع الإيجار, "الشهر" القادم', '2026-12-21T07:00:00Z', 'Asia/Riyadh', '{}')`,
      [a],
    );
    await app.db.query(
      `insert into public.task (account_id, title, priority, status) values ($1, '@SUM(A1:A2) review', 'high', 'todo')`,
      [a],
    );
    await app.db.query(
      `update public.mom set content = $2::jsonb, status = 'saved', saved_at = now() where account_id = $1`,
      [
        a,
        JSON.stringify({
          title: 'Weekly sync',
          participants: ['Moaaz', 'سارة'],
          topics: ['Budget'],
          decisions: ['اعتماد الميزانية'],
          actionItems: [{ text: 'Send plan', owner: 'Sara', dueDate: '2026-12-20' }],
          openIssues: [],
        }),
      ],
    );
  });

  it('US-095 TC-310 RULE-087 CSV: columns, owner time zone, Arabic, BOM, formula-looking cells neutralised', async () => {
    const { zip } = await build();
    const files = unzipSync(zip);
    const reminders = files['readable/reminders.csv']!;
    expect([...reminders.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]); // UTF-8 byte-order mark (Q-9)
    const csv = text(files, 'readable/reminders.csv').split('\r\n');
    expect(csv[0]).toBe('Reminder,Due,Time zone,Status,Channels,Advance notices (minutes),Created');
    // 07:00 UTC is 10:00 in Riyadh; the "=" cell is text (leading apostrophe) and quoted where needed.
    expect(
      csv.some((l) =>
        l.startsWith(`"'=HYPERLINK(""http://x"")",2026-12-20 10:00,Asia/Riyadh,scheduled,in_app,15 60,`),
      ),
    ).toBe(true);
    expect(csv.some((l) => l.startsWith('"دفع الإيجار, ""الشهر"" القادم",2026-12-21 10:00,'))).toBe(true);
    expect(csv.some((l) => l.startsWith('Pay the rent,'))).toBe(true);
    const tasks = text(files, 'readable/tasks.csv');
    expect(tasks).toContain("'@SUM(A1:A2) review,,,,high,todo,"); // Coordinator tasks only (Q-8): details, assignee, due empty
    expect(tasks).toContain('Send the proposal,,Sara,');
    expect(tasks).not.toContain('SAMA circulars'); // tracking tasks stay in JSON
    const usage = text(files, 'readable/usage.csv');
    expect(usage.split('\r\n')[0]).toBe('When,Month,Agent,Kind,Model,Tokens in,Tokens out,Cost (USD)');
    expect(usage).toContain(',2026-11,Legal & Compliance,chat_reply,main-1,100,50,0.001050');
    // Unit checks of the cell rule.
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@x')).toBe("'@x");
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell(5)).toBe('5');
    expect(toCsv(['a'], [['x']])).toBe('﻿a\r\nx\r\n');
  });

  it('US-095 TC-311 RULE-087 one PDF per minutes, report and chat; embedded font; Arabic text; owner time zone', async () => {
    const { zip, readableFiles } = await build();
    const files = unzipSync(zip);
    const pdfs = Object.keys(files).filter((p) => p.startsWith('readable/') && p.endsWith('.pdf'));
    // Conversations: dated in Riyadh (21:30 UTC on the 1st is the 2nd local), numbered when two are equal, none for the Trash.
    expect(pdfs).toContain('readable/chats/2026-12-02 خطة الأسبوع.pdf');
    expect(pdfs).toContain('readable/chats/2026-12-01 Plan call the bank.pdf');
    expect(pdfs).toContain('readable/chats/2026-12-01 Plan call the bank (2).pdf');
    expect(pdfs.some((p) => p.includes('In the trash'))).toBe(false);
    expect(pdfs.some((p) => p.startsWith('readable/notes/'))).toBe(false); // RULE-192: notes are tasks
    expect(pdfs.filter((p) => p.startsWith('readable/meetings/'))).toEqual([
      expect.stringMatching(/^readable\/meetings\/\d{4}-\d{2}-\d{2} Weekly sync\.pdf$/),
    ]);
    expect(pdfs.filter((p) => p.startsWith('readable/reports/'))).toEqual([
      'readable/reports/2026-11-20 Daily report.pdf',
    ]);
    expect(pdfs.filter((p) => p.startsWith('readable/chats/'))).toHaveLength(4);
    expect(pdfs).toContainEqual(
      expect.stringMatching(/^readable\/chats\/\d{4}-\d{2}-\d{2} Contract questions\.pdf$/),
    );
    expect(readableFiles).toBe(pdfs.length + 4); // 3 lists and, since CR-032, what the agents remember

    const arabicChat = files['readable/chats/2026-12-02 خطة الأسبوع.pdf']!;
    const raw = Buffer.from(arabicChat).toString('latin1');
    expect(raw.startsWith('%PDF-')).toBe(true);
    expect(raw).toMatch(/\/FontName \/[A-Z]{6}\+IBMPlexSansArabic-Regular/); // the font is embedded
    // The text can be read back: Arabic letters, the English name and the date in order.
    const { extractText, getDocumentProxy } = await import('unpdf');
    const read = await extractText(await getDocumentProxy(new Uint8Array(arabicChat)), { mergePages: true });
    expect(read.text).toContain('Ahmed');
    expect(read.text).toContain('2026-12-14');
    expect(read.text).toContain('2026-12-02 00:30'); // created 21:30 UTC, shown in the owner's time zone
    for (const letter of 'خطةالأسبوع') expect(read.text).toContain(letter);
    // The minutes hold the saved sections.
    const minutes = Object.keys(files).find((p) => p.startsWith('readable/meetings/'))!;
    const minutesText = (
      await extractText(await getDocumentProxy(new Uint8Array(files[minutes]!)), { mergePages: true })
    ).text;
    for (const word of ['Participants', 'Decisions', 'Action items', 'Send plan', 'Sara', '2026-12-20']) {
      expect(minutesText, word).toContain(word);
    }
    // Unit checks of the text rules found in the Arabic proof.
    expect(directionOf('مرحبا Hello', 'ltr')).toBe('rtl');
    expect(directionOf('Hello مرحبا', 'rtl')).toBe('ltr');
    expect(directionOf('123 ', 'rtl')).toBe('rtl');
    expect(prepareText('في 2026-12-14 الساعة 10:30')).toBe('في ‎2026-12-14‎ الساعة ‎10:30‎');
    expect(prepareText('a\u0000b\r\nc')).toBe('ab\nc');
  });

  it('US-095 TC-311 the PDF writer shapes Arabic: letters take their joined forms in one font, right to left', async () => {
    const doc: PdfDocument = {
      title: 'ملاحظة',
      language: 'ar',
      blocks: [{ kind: 'text', text: 'مرحبا بالعالم لا' }],
    };
    const pdf = await renderPdf(doc);
    const { extractText, getDocumentProxy } = await import('unpdf');
    const read = (await extractText(await getDocumentProxy(pdf), { mergePages: true })).text;
    // The words are all there, in reading order. The lam-alef in "ملاحظة" was drawn as one ligature glyph (the
    // writer shaped the letters), which a text reader gives back as alef then lam: "مالحظة". Unshaped text would
    // come back as "ملاحظة".
    expect(read).toContain('مرحبا بالعالم');
    expect(read).toContain('مالحظة');
    expect(read.indexOf('مالحظة')).toBeLessThan(read.indexOf('مرحبا'));
  });

  it('US-095 TC-312 RULE-087 README.html links every readable file and every JSON file; JSON unchanged; manifest lists the new files', async () => {
    const { zip } = await build();
    const files = unzipSync(zip);
    const readme = text(files, 'README.html');
    expect(readme).toContain('<html lang="en" dir="ltr">');
    const hrefs = new Set([...readme.matchAll(/href="([^"]+)"/g)].map((m) => decodeURIComponent(m[1]!)));
    const readable = Object.keys(files).filter((p) => p.startsWith('readable/'));
    expect(readable.length).toBeGreaterThan(5);
    for (const path of readable) expect(hrefs.has(path), path).toBe(true);
    for (const json of [...Object.keys(EXPORT_SECTIONS), 'manifest.json'])
      expect(hrefs.has(json), json).toBe(true);
    for (const original of Object.keys(files).filter((p) => p.startsWith('files/'))) {
      expect(hrefs.has(original), original).toBe(true); // uploaded files keep their format and are listed
    }
    // Every link points at something in the ZIP; nothing in the page runs code or leaks a secret.
    for (const href of hrefs) expect(files[href], href).toBeDefined();
    expect(readme).not.toMatch(/<script/i);

    // JSON: the same files and shape as before (one object per area, rows per table) plus the manifest extras.
    for (const name of Object.keys(EXPORT_SECTIONS)) {
      const section = JSON.parse(text(files, name)) as Record<string, unknown[]>;
      expect(Object.keys(section), name).toEqual(EXPORT_SECTIONS[name]!.map((p) => p.table.split('.')[1]));
    }
    const manifest = JSON.parse(text(files, 'manifest.json')) as {
      version: number;
      sections: string[];
      readableFiles: number;
      readable: string[];
      readableNotAvailable: unknown[];
      index: string;
      files: number;
    };
    expect(manifest).toMatchObject({ version: 1, index: 'README.html', readableNotAvailable: [], files: 5 });
    expect(manifest.sections).toEqual(Object.keys(EXPORT_SECTIONS));
    expect(new Set(manifest.readable)).toEqual(new Set(readable));
    // RULE-050: no key and no channel credential anywhere in the readable files or the index.
    const everything = [...readable, 'README.html']
      .map((p) => Buffer.from(files[p]!).toString('latin1'))
      .join('');
    expect(everything).not.toContain('SECRETKEY');
    expect(everything).not.toContain('987654321777');
    // Arabic interface: right-to-left page and Arabic headings.
    const ar = unzipSync((await buildExport(app.db, app.store, app.owner.accountId, meta('ar'))).zip);
    expect(text(ar, 'README.html')).toContain('<html lang="ar" dir="rtl">');
    expect(text(ar, 'readable/tasks.csv')).toContain('المهمة,التفاصيل,المسؤول,الموعد,الأولوية,الحالة,أُنشئت');
  });

  it('US-095 TC-313 RULE-087 EC-101 a PDF that cannot be built never fails the export: "not available" in the index and the manifest', async () => {
    const failing = async (doc: PdfDocument) => {
      if (doc.title === 'Plan call the bank') throw new Error('PDF_FAILED');
      return renderPdf(doc);
    };
    const { zip, readableNotAvailable } = await build({ pdf: failing });
    const files = unzipSync(zip);
    expect(readableNotAvailable).toBe(2); // both conversations with that first line
    const manifest = JSON.parse(text(files, 'manifest.json')) as {
      readableNotAvailable: { kind: string; title: string }[];
    };
    expect(manifest.readableNotAvailable.map((n) => n.kind)).toEqual(['chat', 'chat']);
    const readme = text(files, 'README.html');
    expect(readme).toContain('Not available');
    expect(readme).toContain('Plan call the bank');
    expect(Object.keys(files).some((p) => p.includes('Plan call the bank'))).toBe(false);
    // The data is still in the JSON, and the other copies are there.
    expect(text(files, 'threads.json')).toContain('Plan: call the bank');
    expect(Object.keys(files)).toContain('readable/chats/2026-12-02 خطة الأسبوع.pdf');
    // No PDF library at all (null): CSV and the index are still written.
    const none = unzipSync((await build({ pdf: null })).zip);
    expect(Object.keys(none).filter((p) => p.startsWith('readable/') && p.endsWith('.pdf'))).toEqual([]);
    expect(Object.keys(none)).toContain('readable/usage.csv');
  });

  it('US-095 TC-313 EC-102 the readable copies count towards the size cap: over it, EXPORT_TOO_LARGE as before', async () => {
    await expect(build({}, 5_000)).rejects.toThrow('EXPORT_TOO_LARGE');
    // Through the job: a failed export with the same alert, no stored file, and nothing retried.
    const deps = (app.container.dataRights as unknown as { deps: DataRightsDeps }).deps;
    deps.exportMaxBytes = 5_000;
    try {
      await app.db.query(`delete from public.export_job`);
      await app.db.query(`delete from ops.rate_limit_bucket`);
      const cookie = await signInOwner(app);
      const res = await call(
        requestExport,
        apiRequest('POST', '/privacy/exports', {
          cookie,
          headers: { 'idempotency-key': randomUUID(), 'x-reauth-token': await reauth(app, cookie) },
        }),
      );
      const created = await json<ExportBody>(res);
      await app.settle();
      const [row] = await app.db.query<{ status: string; error_code: string }>(
        `select status, error_code from public.export_job where id = $1`,
        [created.id],
      );
      expect(row).toEqual({ status: 'failed', error_code: 'EXPORT_TOO_LARGE' });
    } finally {
      delete deps.exportMaxBytes;
    }
  });

  it('US-095 Q-8 file names: date, then title; numbered when two are equal', () => {
    const used = new Set<string>();
    expect(uniqueName(used, 'readable/notes', '2026-12-01', 'Weekly plan', 'pdf')).toBe(
      'readable/notes/2026-12-01 Weekly plan.pdf',
    );
    expect(uniqueName(used, 'readable/notes', '2026-12-01', 'Weekly plan', 'pdf')).toBe(
      'readable/notes/2026-12-01 Weekly plan (2).pdf',
    );
    expect(uniqueName(used, 'readable/notes', '2026-12-01', 'a/b:c*d?', 'pdf')).toBe(
      'readable/notes/2026-12-01 a b c d.pdf',
    );
  });
});
