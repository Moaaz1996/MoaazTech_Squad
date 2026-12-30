import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as callbackRoute } from '@/app/api/v1/apps/[id]/callback/route';
import { POST as importRoute } from '@/app/api/v1/apps/[id]/files/import/route';
import { GET as folderRoute } from '@/app/api/v1/apps/[id]/files/route';
import { POST as windowRoute } from '@/app/api/v1/apps/[id]/files/window/route';
import { DELETE as disconnectRoute } from '@/app/api/v1/apps/[id]/route';
import { POST as startRoute } from '@/app/api/v1/apps/[id]/start/route';
import { GET as overviewRoute } from '@/app/api/v1/apps/route';
import { POST as refreshRoute } from '@/app/api/v1/documents/[documentId]/refresh/route';
import { GET as listDocuments } from '@/app/api/v1/documents/route';
import { POST as createThread } from '@/app/api/v1/threads/route';
import { cleanUpAppLinks } from '@/jobs/system';
import type { SystemDb } from '@/lib/db/types';
import type { AppOverview } from '@/modules/apps';
import type { DocumentApi } from '@/modules/documents';

import { APPS_ENV, calendars, type FakeProvider } from '../support/fake-calendars';
import { docx, pdf } from '../support/files';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, reauth, signInOwner, type TestApp } from './support/app';
import { connectAi, json, postJson, resetSlice7 } from './support/slice7';

/**
 * CR-035 step 1b (US-148; RULE-150, EC-293..EC-295, EC-348; TC-527, TC-569): files from OneDrive and Google Drive through the real
 * routes, services and row rules, against test doubles.
 */
const { microsoft, google } = calendars;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
let app: TestApp;
let cookie: string;

beforeAll(async () => {
  app = await createTestApp(APPS_ENV);
});
afterAll(async () => app.close());
const rows = (sql: string, args: unknown[] = []) => app.db.query<Record<string, never>>(sql, args);
const count = async (table: string) => (await rows(`select 1 from ${table}`)).length;

beforeEach(async () => {
  await resetSlice7(app);
  for (const table of [
    'public.app_connection',
    'public.proposal',
    'public.kb_item',
    'public.document',
    'ops.storage_deletion',
    'ops.oauth_pkce_state',
    'ops.rate_limit_bucket',
  ])
    await app.db.query(`delete from ${table}`);
  await app.db.query(
    `update platform.setting set apps_open = '{microsoft_files,google_files,google_calendar}'`,
  );
  await app.db.query(`update platform.plan set app_files_calendars = true where account_type = 'individual'`);
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 2) on conflict do nothing`,
    [app.owner.accountId],
  );
  microsoft.reset();
  google.reset();
  app.models.reset();
  app.store.reset();
  cookie = await signInOwner(app);
  await connectAi(app);
});

const get = (path: string) => apiRequest('GET', path, { cookie });
const back = async (id: FakeProvider, query: Record<string, string>) => {
  const res = await call(
    callbackRoute,
    apiRequest('GET', `/apps/${id}/callback?${new URLSearchParams(query).toString()}`, {
      cookie,
      account: null,
      csrf: false,
    }),
    { id },
  );
  expect(res.status).toBe(303);
  return new URL(res.headers.get('location')!);
};
async function connect(id: FakeProvider, parts = ['files']): Promise<string> {
  const res = await call(
    startRoute,
    apiRequest('POST', `/apps/${id}/start`, {
      cookie,
      body: { parts, agentIds: [], agreed: true },
      headers: { 'x-reauth-token': await reauth(app, cookie) },
    }),
    { id },
  );
  const url = new URL((await json<{ authUrl: string }>(res)).authUrl);
  const page = await back(id, { code: 'good-code', state: url.searchParams.get('state')! });
  expect(page.searchParams.get('result')).toBe('connected');
  return (await overview()).connections.find((c) => c.provider === id)!.id;
}
async function overview(): Promise<AppOverview> {
  const view = await json<AppOverview>(await call(overviewRoute, get('/apps')));
  expect(contractErrors('AppOverview', view)).toEqual([]);
  return view;
}
async function add(id: string, fileId: string, over: Record<string, unknown> = {}): Promise<Response> {
  const res = await call(
    importRoute,
    apiRequest('POST', `/apps/${id}/files/import`, {
      cookie,
      body: { fileId, purpose: 'knowledge', ...over },
    }),
    { id },
  );
  await app.settle();
  return res;
}
const refresh = async (documentId: string) => {
  const res = await call(refreshRoute, apiRequest('POST', `/documents/${documentId}/refresh`, { cookie }), {
    documentId,
  });
  await app.settle();
  return res;
};
const code = async (res: Response) => ((await res.json()) as { code: string }).code;
const knowledge = async () =>
  (await json<{ items: DocumentApi[] }>(await call(listDocuments, get('/documents?limit=50')))).items;
const text = (value: string) => Buffer.from(value);

describe('US-148 OneDrive', () => {
  it('TC-527 shows one folder at a time, and only what can be added may be chosen', async () => {
    const id = await connect('microsoft');
    microsoft.files = [
      { id: 'dir', name: 'Work' },
      { id: 'a', name: 'Policy.docx', bytes: docx(['One']), parent: 'dir' },
      { id: 'b', name: 'Film.mp4', bytes: text('x'), parent: 'dir' },
      { id: 'c', name: 'Big.pdf', bytes: text('x'), size: 26 * 1024 * 1024, parent: 'dir' },
    ];
    const folder = async (query = '') =>
      json<{ entries: { name: string; allowed: boolean }[] }>(
        await call(folderRoute, get(`/apps/${id}/files${query}`), { id }),
      );
    const top = await folder();
    expect(contractErrors('AppFolder', top)).toEqual([]);
    expect(top.entries.map((e) => e.name)).toEqual(['Work']); // no notebooks
    expect((await folder('?folder=dir')).entries.map((e) => [e.name, e.allowed])).toEqual([
      ['Policy.docx', true],
      ['Film.mp4', false],
      ['Big.pdf', false],
    ]);
    const bad = await call(folderRoute, get(`/apps/${id}/files?folder=${encodeURIComponent('../me')}`), {
      id,
    });
    expect(bad.status).toBe(400);
    expect(microsoft.calls.every((c) => c.name === 'folder')).toBe(true);
  });

  it('TC-527 a chosen file becomes a knowledge file by the rules of an upload; only this file is read', async () => {
    const id = await connect('microsoft');
    microsoft.files = [
      { id: 'a', name: 'Policy 2027.docx', bytes: docx(['Holidays are 30 days.']) },
      { id: 'b', name: 'Private.txt', bytes: text('secret') },
    ];
    const res = await add(id, 'a');
    expect(res.status).toBe(202);
    const body = (await res.json()) as { document: DocumentApi; duplicate: boolean };
    expect(contractErrors('CopiedFile', body)).toEqual([]);
    const [doc] = await knowledge();
    expect(doc).toMatchObject({
      filename: 'Policy 2027.docx',
      status: 'ready',
      source: 'microsoft',
      mimeType: DOCX,
    });
    expect(microsoft.calls.map((c) => [c.name, c.args.id])).toEqual([
      ['file', 'a'],
      ['content', 'a'],
    ]);
    expect(microsoft.changes).toEqual([]);
    // The same content again: nothing new.
    const again = await add(id, 'a', { replaceDocumentId: doc!.id });
    expect(again.status).toBe(200);
    expect(await count('public.document')).toBe(1);
  });

  it('EC-293, EC-294 refuses a wrong type, a size, and asks when the name is taken', async () => {
    const id = await connect('microsoft');
    microsoft.files = [
      { id: 'a', name: 'Notes.txt', bytes: text('One') },
      { id: 'b', name: 'Film.mp4', bytes: text('x') },
      { id: 'c', name: 'Big.pdf', bytes: text('x'), size: 26 * 1024 * 1024 },
      { id: 'd', name: 'Notes.txt', bytes: text('Two') },
      { id: 'e', name: 'Fake.pdf', bytes: text('not a pdf') },
    ];
    expect((await add(id, 'a')).status).toBe(202);
    expect(await code(await add(id, 'b'))).toBe('FILE_TYPE_NOT_ALLOWED');
    expect(await code(await add(id, 'c'))).toBe('FILE_TOO_LARGE');
    expect(await code(await add(id, 'missing'))).toBe('APP_FILE_NOT_FOUND');
    const taken = await add(id, 'd');
    expect(taken.status).toBe(409);
    const { existingDocument } = (await taken.json()) as { existingDocument: { id: string } };
    expect((await add(id, 'd', { replaceDocumentId: existingDocument.id })).status).toBe(202);
    await add(id, 'e');
    const list = await knowledge();
    expect(list.filter((d) => d.filename === 'Notes.txt')).toHaveLength(1);
    expect(list.find((d) => d.filename === 'Fake.pdf')?.rejectionReason).toBe('FILE_TYPE_NOT_ALLOWED');
    microsoft.script = [503];
    expect(await code(await add(id, 'a'))).toBe('SERVICE_UNAVAILABLE');
  });

  it('a file for a chat is an attachment of that conversation', async () => {
    const id = await connect('microsoft');
    microsoft.files = [{ id: 'a', name: 'Offer.pdf', bytes: pdf('Price 10') }];
    const { id: threadId } = await json<{ id: string }>(await postJson(createThread, '/threads', cookie, {}));
    const res = await add(id, 'a', { purpose: 'context', threadId });
    expect(((await res.json()) as { document: DocumentApi }).document).toMatchObject({
      purpose: 'context',
      threadId,
    });
    expect(await knowledge()).toEqual([]);
    expect((await add(id, 'a', { purpose: 'context' })).status).toBe(400);
  });

  it('EC-295 gets the newest version, and keeps the copy when the original is gone', async () => {
    const id = await connect('microsoft');
    microsoft.files = [{ id: 'a', name: 'Notes.txt', bytes: text('One') }];
    await add(id, 'a');
    const [first] = await knowledge();
    expect((await refresh(first!.id)).status).toBe(200); // nothing new
    microsoft.files[0]!.bytes = text('Two');
    microsoft.files[0]!.name = 'Renamed.txt';
    expect((await refresh(first!.id)).status).toBe(202);
    const [second] = await knowledge();
    expect(second).toMatchObject({ filename: 'Notes.txt', source: 'microsoft' });
    expect(second!.id).not.toBe(first!.id);
    microsoft.files = [];
    expect(await code(await refresh(second!.id))).toBe('APP_FILE_NOT_FOUND');
    // TC-569 (3): the copy from OneDrive stays; without a connection there is no newer version.
    await call(disconnectRoute, apiRequest('DELETE', `/apps/${id}`, { cookie }), { id });
    expect(await knowledge()).toHaveLength(1);
    expect(await code(await refresh(second!.id))).toBe('APP_RECONNECT_NEEDED');
  });

  it('RULE-154 a closed app and a connection for calendars alone give no files', async () => {
    const id = await connect('microsoft');
    await app.db.query(`update platform.setting set apps_open = '{google_calendar}'`);
    expect(await code(await add(id, 'a'))).toBe('APP_LINK_UNAVAILABLE');
    const calendar = await connect('google', ['calendar']);
    expect((await add(calendar, 'a')).status).toBe(404);
    expect((await add(randomUUID(), 'a')).status).toBe(404);
  });
});

describe('US-148 Google Drive', () => {
  const files = () => [
    { id: 'g1', name: 'Plan', mimeType: 'application/vnd.google-apps.document', bytes: docx(['The plan']) },
    { id: 'g2', name: 'Report', mimeType: 'text/plain', bytes: text('Report text') },
  ];

  it('TC-527 the window of Google brings the chosen files back once, to the page the person came from', async () => {
    const id = await connect('google');
    const open = async (place: string) =>
      call(
        windowRoute,
        apiRequest('POST', `/apps/${id}/files/window`, {
          cookie,
          body: { place },
          headers: { 'accept-language': 'ar' }, // the page is in Arabic, the browser in English
        }),
        { id },
      );
    const { url } = await json<{ url: string }>(await open('knowledge'));
    const state = new URL(url).searchParams.get('state')!;
    const page = await back('google', { state, code: 'x', picked_file_ids: 'g1,g2,../bad' });
    expect(page.pathname).toBe('/ar/knowledge');
    expect(page.searchParams.get('app')).toBe(id);
    expect(page.searchParams.get('files')).toBe('g1,g2');
    expect((await back('google', { state, picked_file_ids: 'g1' })).pathname).toBe('/en/settings/apps');
    expect((await open('https://evil.test')).status).toBe(400);
    expect(google.calls).toEqual([]); // nothing is read before the person adds the files
    const cancelled = new URL((await json<{ url: string }>(await open('knowledge'))).url);
    const empty = await back('google', {
      state: cancelled.searchParams.get('state')!,
      error: 'access_denied',
    });
    expect(empty.searchParams.get('files')).toBe('');
  });

  it("copies Google's own formats as Office files and gives a missing ending", async () => {
    const id = await connect('google');
    google.files = files();
    await add(id, 'g1');
    await add(id, 'g2');
    expect((await knowledge()).map((d) => [d.filename, d.status, d.source]).sort()).toEqual([
      ['Plan.docx', 'ready', 'google'],
      ['Report.txt', 'ready', 'google'],
    ]);
    expect(google.calls.find((c) => c.name === 'content')?.args.exportMimeType).toBe(DOCX);
    expect(await code(await add(id, 'not-picked'))).toBe('APP_FILE_NOT_FOUND');
  });

  it('TC-569, EC-348 disconnecting deletes the copies, what was taken from them and the stored files', async () => {
    const id = await connect('google');
    google.files = files();
    await add(id, 'g1');
    await add(id, 'g2');
    const own = await connect('microsoft');
    microsoft.files = [{ id: 'a', name: 'Mine.txt', bytes: text('Mine') }];
    await add(own, 'a');
    await app.db.transaction(async (tx) => {
      await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
      await tx.query(
        `insert into public.kb_item (account_id, title, body, scope, source_type, content_hash, source_document_id)
         select account_id, 'From ' || filename, filename, 'shared', 'manual', sha256, id from public.document`,
      );
    });
    const before = await rows(
      `select storage_key, text_key from public.document where filename <> 'Mine.txt'`,
    );
    const connection = (await overview()).connections.find((c) => c.id === id)!;
    expect(connection.copiedFiles).toBe(2);
    await call(disconnectRoute, apiRequest('DELETE', `/apps/${id}`, { cookie }), { id });
    expect((await knowledge()).map((d) => d.filename)).toEqual(['Mine.txt']);
    const left = await rows(`select distinct source_document_id from public.kb_item`);
    expect(left).toHaveLength(1);
    for (const row of before)
      for (const key of Object.values(row)) if (key) expect(await app.store.exists(key)).toBe(false);
  });

  it('EC-348 a connection that ends by itself: the rows go at once, the stored files with the next clean-up', async () => {
    const id = await connect('google');
    google.files = files();
    await add(id, 'g2');
    const [row] = await rows(`select storage_key from public.document`);
    const key = String(row!.storage_key);
    await app.db.query(`delete from public.app_connection where id = $1`, [id]);
    expect(await count('public.document')).toBe(0);
    expect(await app.store.exists(key)).toBe(true);
    await cleanUpAppLinks(app.db as unknown as SystemDb, app.store, app.clock.now());
    expect(await app.store.exists(key)).toBe(false);
    expect(await count('ops.storage_deletion')).toBe(0);
  });
});
