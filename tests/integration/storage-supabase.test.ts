import { randomUUID } from 'node:crypto';

import { unzipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as completeUpload } from '@/app/api/v1/documents/[documentId]/complete/route';
import { GET as getDocument } from '@/app/api/v1/documents/[documentId]/route';
import { POST as uploadUrl } from '@/app/api/v1/documents/upload-url/route';
import { POST as completeChunk } from '@/app/api/v1/meetings/[meetingId]/chunks/[seq]/complete/route';
import { POST as chunkUrl } from '@/app/api/v1/meetings/[meetingId]/chunks/upload-url/route';
import { POST as finish } from '@/app/api/v1/meetings/[meetingId]/finish/route';
import { GET as getMeeting } from '@/app/api/v1/meetings/[meetingId]/route';
import { POST as createMeeting } from '@/app/api/v1/meetings/route';
import { POST as deleteEverything } from '@/app/api/v1/privacy/delete-everything/route';
import { DELETE_CATEGORIES } from '@/lib/delete-categories';
import { GET as getExport } from '@/app/api/v1/privacy/exports/[exportId]/route';
import { POST as requestExport } from '@/app/api/v1/privacy/exports/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { MB } from '@/lib/storage/limits';
import type { DataRightsDeps } from '@/modules/privacy';
import { accountPrefixes } from '@/lib/storage/object-store';
import { SupabaseObjectStore } from '@/lib/storage/supabase-storage';

import { wavBytes } from '../support/audio';
import { FakeS3 } from '../support/fake-s3';
import { fakeKey } from '../support/fake-keys';
import * as files from '../support/files';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, reauth, signInOwner, type TestApp } from './support/app';

/**
 * CR-008: the upload, meeting, export and delete-everything flows through the real container with the Supabase
 * Storage adapter (S3 protocol) against a fake S3 service that checks SigV4 signatures, expiry, length and type
 * like the real one. The browser's PUT goes to the presigned URL exactly as the API returned it. No network.
 */
const REF = 'gsfiovkwqhikushiflss';
const STORAGE_ORIGIN = `https://${REF}.storage.supabase.co`;
const ACCESS_KEY_ID = 'c0ffee00c0ffee00c0ffee00c0ffee00';
const SECRET = fakeKey('supabase', 's3');
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);

let app: TestApp;
let cookie: string;
let fake: FakeS3;
let objectStore: SupabaseObjectStore;

beforeAll(async () => {
  let now = () => new Date();
  fake = new FakeS3({
    basePath: '/storage/v1/s3',
    bucket: 'msq-staging',
    region: 'eu-central-1',
    accessKeyId: ACCESS_KEY_ID,
    secretAccessKey: SECRET,
    now: () => now(),
    pageSize: 3,
  });
  objectStore = new SupabaseObjectStore({
    projectUrl: `https://${REF}.supabase.co`,
    region: 'eu-central-1',
    accessKeyId: ACCESS_KEY_ID,
    secretAccessKey: SECRET,
    bucket: 'msq-staging',
    fetch: fake.fetch,
  });
  // STORAGE_PROVIDER=supabase: the per-file limit defaults to the Free plan's 50 MB (CR-008).
  app = await createTestApp(
    { SESSION_IDLE_MINUTES: '200000', SESSION_MAX_HOURS: '200000', STORAGE_PROVIDER: 'supabase' },
    { objectStore },
  );
  now = () => app.clock.now();
  cookie = await signInOwner(app);
  await addConnection('chat', 'openai', fakeKey('chat', 'a9F2'));
  await addConnection('speech', 'groq', fakeKey('speech', 'a9F2'));
  app.models.use((_target, c) =>
    c.system.includes('Minutes of Meeting')
      ? {
          chunks: [
            JSON.stringify({
              title: 'Sync',
              participants: [],
              topics: [],
              decisions: [],
              actionItems: [],
              openIssues: [],
            }),
          ],
        }
      : { chunks: ['A short sync.'] },
  );
});
afterAll(async () => app.close());
beforeEach(() => setContainerForTests(app.container));

async function addConnection(purpose: 'chat' | 'speech', provider: string, key: string): Promise<void> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, key);
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, $2, 'primary', $3, 'a9F2', $4, 'active', now()) returning id`,
    [app.owner.accountId, purpose, provider, secretId],
  );
  if (purpose === 'chat') {
    await app.db.query(
      `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at)
       values ($1, $2, '{"items":[{"id":"fast-model-1"}]}'::jsonb, now())`,
      [row!.id, app.owner.accountId],
    );
  }
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, $2, 1) on conflict do nothing`,
    [app.owner.accountId, provider],
  );
}

function req(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  return apiRequest(method, path, { cookie, body, headers: { 'idempotency-key': randomUUID(), ...headers } });
}

/** The browser: PUT the bytes to the presigned URL with the returned headers. */
async function browserPut(signed: { uploadUrl: string; headers: Record<string, string> }, bytes: Uint8Array) {
  return fake.fetch(signed.uploadUrl, { method: 'PUT', headers: signed.headers, body: bytes as BodyInit });
}

async function documentUpload(bytes: Uint8Array, sent = bytes) {
  const res = await call(
    uploadUrl,
    req('POST', '/documents/upload-url', {
      // A unique name per upload: knowledge-file names are unique (RULE-077).
      filename: `notes-${files.sha256(bytes).slice(0, 8)}.txt`,
      mimeType: 'text/plain',
      sizeBytes: bytes.byteLength,
      sha256: files.sha256(bytes),
      purpose: 'knowledge',
    }),
  );
  expect(res.status).toBe(201);
  const body = (await res.json()) as {
    document: { id: string };
    upload: { uploadUrl: string; headers: Record<string, string>; expiresAt: string };
  };
  expect(contractErrors('UploadUrlResponse', body)).toEqual([]);
  const put = await browserPut(body.upload, sent);
  return { id: body.document.id, upload: body.upload, putStatus: put.status };
}

async function documentStatus(id: string) {
  await call(completeUpload, req('POST', `/documents/${id}/complete`), { documentId: id });
  await app.settle();
  const res = await call(getDocument, req('GET', `/documents/${id}`), { documentId: id });
  return (await res.json()) as { status: string; rejectionReason: string | null };
}

describe('CR-008 Supabase Storage: document uploads (US-019)', () => {
  it('US-019 TC-059 the presigned URL is on the project storage host, 10 minutes, and the upload is processed', async () => {
    const bytes = files.text('Supabase storage works.');
    const { id, upload, putStatus } = await documentUpload(bytes);
    const url = new URL(upload.uploadUrl);
    expect(url.origin).toBe(STORAGE_ORIGIN);
    expect(url.pathname.startsWith('/storage/v1/s3/msq-staging/documents/')).toBe(true);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(new Date(upload.expiresAt).getTime() - app.clock.now().getTime()).toBe(600_000);
    expect(putStatus).toBe(200);
    expect(await documentStatus(id)).toMatchObject({ status: 'ready' });
    // The extracted text is stored server-side through the same adapter.
    const [row] = await app.db.query<{ text_key: string }>(
      `select text_key from public.document where id = $1`,
      [id],
    );
    expect(new TextDecoder().decode(fake.objects.get(row!.text_key)!.body)).toContain(
      'Supabase storage works.',
    );
  });

  it('US-019 TC-060 RULE-011 other bytes cannot be PUT on the signed URL; same-length tampering is caught on completion', async () => {
    const original = files.text('original!');
    const longer = await documentUpload(original, files.text('original!!'));
    expect(longer.putStatus).toBe(403); // the length is part of the signature
    const sameLength = await documentUpload(files.text('original?'), files.text('tampered!'));
    expect(sameLength.putStatus).toBe(200);
    expect(await documentStatus(sameLength.id)).toMatchObject({
      status: 'rejected',
      rejectionReason: 'FILE_UNREADABLE',
    });
  });
});

describe('CR-008 Supabase Storage: meeting recording (US-035, US-036)', () => {
  it('US-035 TC-119 chunks go to storage with presigned PUTs and are transcribed from it', async () => {
    const created = await call(
      createMeeting,
      req('POST', '/meetings', { source: 'recorded', consentConfirmed: true, languageHint: 'en' }),
    );
    expect(created.status).toBe(201);
    const { meeting } = (await created.json()) as { meeting: { id: string } };
    const audio = wavBytes(3);
    const signedRes = await call(
      chunkUrl,
      req('POST', `/meetings/${meeting.id}/chunks/upload-url`, {
        seq: 0,
        sizeBytes: audio.byteLength,
        durationSeconds: 3,
      }),
      { meetingId: meeting.id },
    );
    expect(signedRes.status).toBe(201);
    const signed = (await signedRes.json()) as { uploadUrl: string; headers: Record<string, string> };
    expect(contractErrors('SignedUpload', signed)).toEqual([]);
    expect(new URL(signed.uploadUrl).origin).toBe(STORAGE_ORIGIN);
    expect((await browserPut(signed, audio)).status).toBe(200);
    const done = await call(completeChunk, req('POST', `/meetings/${meeting.id}/chunks/0/complete`), {
      meetingId: meeting.id,
      seq: '0',
    });
    expect(done.status).toBe(202);
    await app.settle();
    await call(finish, req('POST', `/meetings/${meeting.id}/finish`, { reason: 'stopped' }), {
      meetingId: meeting.id,
    });
    await app.settle();
    const view = (await (
      await call(getMeeting, req('GET', `/meetings/${meeting.id}`), { meetingId: meeting.id })
    ).json()) as { status: string; chunks: { status: string }[] };
    expect(view.status).toBe('ready');
    expect(view.chunks).toEqual([{ seq: 0, status: 'transcribed' }]);
    expect([...fake.objects.keys()].some((k) => k.startsWith(`meeting-text/${app.owner.accountId}/`))).toBe(
      true,
    );
  });
});

describe('CR-008 Supabase Storage: per-file limit (50 MB on the Free plan)', () => {
  const meetingUpload = (sizeBytes: number, language = 'en') =>
    call(
      createMeeting,
      apiRequest('POST', '/meetings', {
        cookie,
        body: { source: 'uploaded', consentConfirmed: true, file: { mimeType: 'audio/wav', sizeBytes } },
        headers: { 'idempotency-key': randomUUID(), 'accept-language': language },
      }),
    );

  it('US-038 RULE-071 an uploaded meeting file over 50 MB is refused before any upload URL, naming the limit', async () => {
    const before = await app.db.query(`select id from public.meeting`);
    const over = await meetingUpload(50 * MB + 1);
    expect(over.status).toBe(422);
    const problem = (await over.json()) as { code: string; detail: string; maxBytes: number };
    expect(contractErrors('Problem', problem)).toEqual([]);
    expect(problem).toMatchObject({
      code: 'FILE_TOO_LARGE',
      maxBytes: 50 * MB,
      detail:
        'The audio file is too large. The limit is 50 MB per file. Record the meeting with the in-app recorder, or upload a shorter file.',
    });
    const arabic = (await (await meetingUpload(300 * MB, 'ar')).json()) as { detail: string };
    expect(arabic.detail).toBe(
      'الملف الصوتي كبير جدًا. الحد الأقصى 50 ميغابايت لكل ملف. سجّل الاجتماع بمسجّل التطبيق، أو ارفع ملفًا أقصر.',
    );
    // Nothing was created and no upload slot was signed.
    expect(await app.db.query(`select id from public.meeting`)).toEqual(before);
    // Exactly 50 MB is accepted, with a presigned PUT for exactly that length.
    const ok = await meetingUpload(50 * MB);
    expect(ok.status).toBe(201);
    const { upload } = (await ok.json()) as { upload: { uploadUrl: string } };
    expect(new URL(upload.uploadUrl).origin).toBe(STORAGE_ORIGIN);
  });

  it('US-019 RULE-011 documents keep their 25 MB limit (below the storage limit)', async () => {
    const res = await call(
      uploadUrl,
      req('POST', '/documents/upload-url', {
        filename: 'big.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 25 * MB + 1,
        sha256: 'a'.repeat(64),
        purpose: 'knowledge',
      }),
    );
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({
      code: 'FILE_TOO_LARGE',
      detail: 'Max 25 MB per file.',
      maxBytes: 25 * MB,
    });
  });

  it('US-019 a store limit below 25 MB (defence in depth) refuses documents with that limit, in the request language', async () => {
    const deps = (app.container.documents as unknown as { deps: { storageMaxFileBytes?: number | null } })
      .deps;
    const limit = deps.storageMaxFileBytes;
    deps.storageMaxFileBytes = 10 * MB;
    try {
      const ask = (language: string) =>
        call(
          uploadUrl,
          apiRequest('POST', '/documents/upload-url', {
            cookie,
            body: {
              filename: 'a.pdf',
              mimeType: 'application/pdf',
              sizeBytes: 10 * MB + 1,
              sha256: 'b'.repeat(64),
              purpose: 'knowledge',
            },
            headers: { 'idempotency-key': randomUUID(), 'accept-language': language },
          }),
        );
      expect(await (await ask('en')).json()).toMatchObject({
        code: 'FILE_TOO_LARGE',
        maxBytes: 10 * MB,
        detail: 'The file is too large. The limit is 10 MB per file.',
      });
      expect(((await (await ask('ar')).json()) as { detail: string }).detail).toBe(
        'الملف كبير جدًا. الحد الأقصى 10 ميغابايت لكل ملف.',
      );
    } finally {
      deps.storageMaxFileBytes = limit;
    }
  });

  it('US-055 TD-046 an export larger than the storage limit fails with EXPORT_TOO_LARGE and an alert naming it; nothing is stored', async () => {
    const deps = (app.container.dataRights as unknown as { deps: DataRightsDeps }).deps;
    const limit = deps.storageMaxFileBytes;
    expect(limit).toBe(50 * MB);
    // A 1.5 MB document; the store's limit is lowered to 1 MB for this test (the same rule as 50 MB). Kept small:
    // the upload is also indexed section by section, which is slow on the in-process database (TD-078).
    const big = files.text('x'.repeat(1.5 * MB));
    const { id: docId } = await documentUpload(big);
    expect(await documentStatus(docId)).toMatchObject({ status: 'ready' });
    deps.storageMaxFileBytes = 1 * MB;
    try {
      const res = await call(
        requestExport,
        req('POST', '/privacy/exports', undefined, { 'x-reauth-token': await reauth(app, cookie) }),
      );
      expect(res.status).toBe(202);
      const { id } = (await res.json()) as { id: string };
      await app.settle();
      const [row] = await app.db.query<{ status: string; error_code: string; storage_key: string | null }>(
        `select status, error_code, storage_key from public.export_job where id = $1`,
        [id],
      );
      expect(row).toEqual({ status: 'failed', error_code: 'EXPORT_TOO_LARGE', storage_key: null });
      const [alert] = await app.db.query<{ body: string }>(
        `select body from public.notification where dedupe_key = $1`,
        [`export_failed:${id}`],
      );
      expect(alert?.body).toContain('1 MB');
      expect([...fake.objects.keys()].some((k) => k.includes(id))).toBe(false);
    } finally {
      deps.storageMaxFileBytes = limit;
      await app.db.query(`delete from public.export_job`);
      await app.db.query(`delete from ops.rate_limit_bucket`);
    }
  });
});

describe('CR-008 Supabase Storage: export and delete everything (US-055, US-056)', () => {
  it('US-055 RULE-063 the export is stored and its link is a 15-minute presigned GET on the storage host', async () => {
    const res = await call(
      requestExport,
      req('POST', '/privacy/exports', undefined, { 'x-reauth-token': await reauth(app, cookie) }),
    );
    expect(res.status).toBe(202);
    const { id } = (await res.json()) as { id: string };
    await app.settle();
    const ready = (await (
      await call(getExport, req('GET', `/privacy/exports/${id}`), { exportId: id })
    ).json()) as {
      status: string;
      downloadUrl: string;
    };
    expect(ready.status).toBe('ready');
    const link = new URL(ready.downloadUrl);
    expect(link.origin).toBe(STORAGE_ORIGIN);
    expect(link.searchParams.get('X-Amz-Expires')).toBe('900');
    const download = await fake.fetch(ready.downloadUrl);
    expect(download.status).toBe(200);
    expect(download.headers.get('content-disposition')).toMatch(
      /^attachment; filename="moaaztech-squad-export-/,
    );
    const zip = unzipSync(new Uint8Array(await download.arrayBuffer()));
    expect(Object.keys(zip).length).toBeGreaterThan(0);
    app.clock.advance(15 * 60_000 + 1);
    expect((await fake.fetch(ready.downloadUrl)).status).toBe(403);
  });

  it('US-056 TC-172 RULE-062 every object of the account is deleted (listed across pages); others are kept', async () => {
    const store = objectStore;
    const account = app.owner.accountId;
    for (const prefix of accountPrefixes(account)) {
      await store.put(`${prefix}extra-1`, 'x', 'text/plain');
      await store.put(`${prefix}extra-2`, 'x', 'text/plain');
    }
    await store.put('documents/other-account/keep', 'x', 'text/plain');
    expect([...fake.objects.keys()].filter((k) => k.includes(`/${account}/`)).length).toBeGreaterThan(10);
    const res = await call(
      deleteEverything,
      apiRequest('POST', '/privacy/delete-everything', {
        cookie,
        body: { confirmationPhrase: 'DELETE EVERYTHING', categories: [...DELETE_CATEGORIES] },
        headers: { 'x-reauth-token': await reauth(app, cookie) },
      }),
    );
    expect(res.status).toBe(202);
    await app.settle();
    expect([...fake.objects.keys()].filter((k) => k.includes(`/${account}/`))).toEqual([]);
    expect(fake.objects.has('documents/other-account/keep')).toBe(true);
    expect(fake.requests.filter((r) => r.status === 403 && !r.presigned)).toEqual([]);
  });
});
