import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DELETE as trashDocument, GET as getDocument } from '@/app/api/v1/documents/[documentId]/route';
import { POST as completeUpload } from '@/app/api/v1/documents/[documentId]/complete/route';
import { GET as listDocuments } from '@/app/api/v1/documents/route';
import { POST as uploadUrl } from '@/app/api/v1/documents/upload-url/route';
import { POST as restoreItem } from '@/app/api/v1/trash/[itemType]/[itemId]/restore/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';

import * as files from '../support/files';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * Slice 4 documents: US-019, US-046 (API-046..050, API-106/107 for documents). Real services and SQL on
 * PGlite; in-memory object storage and fake AI models (no network).
 */
let app: TestApp;
let cookie: string;
/** CR-009 (RULE-074): chat attachments (`context`) belong to a conversation. */
let threadId: string;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);

const MIME = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  png: 'image/png',
  jpg: 'image/jpeg',
} as const;

interface Doc {
  id: string;
  filename: string;
  status: string;
  rejectionReason: string | null;
  noTextReason: string | null;
  pageCount: number | null;
}

beforeAll(async () => {
  app = await createTestApp();
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  app.models.reset();
  app.store.reset();
  await app.db.query(`delete from public.document`);
  await app.db.query(`delete from public.thread`);
  threadId = randomUUID();
  await app.db.query(`insert into public.thread (id, account_id, title) values ($1, $2, 'Files')`, [
    threadId,
    app.owner.accountId,
  ]);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from secure.secret`);
  await app.db.query(`delete from ops.model_list_cache`);
  await app.db.query(`delete from public.data_transfer_ack`);
  await addConnection(['fast-model-1']);
});

async function addConnection(models: string[], ack = true): Promise<void> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-primary-a9F2');
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now()) returning id`,
    [app.owner.accountId, secretId],
  );
  await app.db.query(
    `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at) values ($1, $2, $3::jsonb, now())`,
    [
      row!.id,
      app.owner.accountId,
      { items: models.map((id) => ({ id, name: id, contextWindow: null, supportsTools: null })) },
    ],
  );
  if (ack) {
    await app.db.query(
      `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 1)`,
      [app.owner.accountId],
    );
  }
}

async function requestUpload(input: Record<string, unknown>, key = randomUUID()): Promise<Response> {
  const body = input.purpose === 'context' && !('threadId' in input) ? { ...input, threadId } : input;
  return call(
    uploadUrl,
    apiRequest('POST', '/documents/upload-url', { cookie, body, headers: { 'idempotency-key': key } }),
  );
}

/** The browser flow: upload-url → PUT to storage → complete → processing finishes. */
async function upload(
  filename: string,
  mimeType: string,
  bytes: Uint8Array,
  purpose: 'context' | 'knowledge' = 'context',
): Promise<Doc> {
  const res = await requestUpload({
    filename,
    mimeType,
    sizeBytes: bytes.byteLength,
    sha256: files.sha256(bytes),
    purpose,
  });
  expect([200, 201]).toContain(res.status);
  const body = (await res.json()) as {
    document: Doc;
    duplicate: boolean;
    upload: { uploadUrl: string } | null;
  };
  expect(contractErrors('UploadUrlResponse', body)).toEqual([]);
  if (body.upload) {
    app.store.upload(app.store.presigned.at(-1)!.key, bytes);
    const done = await call(
      completeUpload,
      apiRequest('POST', `/documents/${body.document.id}/complete`, { cookie }),
      {
        documentId: body.document.id,
      },
    );
    expect(done.status).toBe(202);
    const processing = (await done.json()) as Doc;
    expect(processing.status).toBe('processing');
    expect(contractErrors('Document', processing)).toEqual([]);
    await app.settle();
  }
  return getDoc(body.document.id);
}

async function getDoc(id: string): Promise<Doc> {
  const res = await call(getDocument, apiRequest('GET', `/documents/${id}`, { cookie }), { documentId: id });
  expect(res.status).toBe(200);
  const doc = (await res.json()) as Doc;
  expect(contractErrors('Document', doc)).toEqual([]);
  return doc;
}

async function chunks(id: string): Promise<string[]> {
  const rows = await app.db.query<{ content: string }>(
    `select content from public.document_chunk where document_id = $1 order by chunk_no`,
    [id],
  );
  return rows.map((r) => r.content);
}

describe('US-019 upload documents (API-046, API-047, API-048)', () => {
  it('US-019 FR-014 extracts text from every listed type and stores it for retrieval', async () => {
    const cases: [string, string, Uint8Array, string, number | null][] = [
      [
        'contract.pdf',
        MIME.pdf,
        files.pdf('The supplier shall deliver monthly'),
        'supplier shall deliver monthly',
        1,
      ],
      [
        'policy.docx',
        MIME.docx,
        files.docx(['HR policy', 'Leave is 30 days & paid']),
        'Leave is 30 days & paid',
        null,
      ],
      [
        'budget.xlsx',
        MIME.xlsx,
        files.xlsx([
          ['Item', 'Cost'],
          ['Rent', 1200],
          ['inline:Note', 'ok'],
        ]),
        'Rent\t1200',
        1,
      ],
      [
        'deck.pptx',
        MIME.pptx,
        files.pptx([['Q1 plan'], ['Hiring', 'Two engineers']]),
        '[Slide 2]\nHiring\nTwo engineers',
        2,
      ],
      ['notes.txt', MIME.txt, files.text('﻿Plain notes\r\nline two'), 'Plain notes\nline two', null],
      ['readme.md', MIME.md, files.text('# Title\n\nBody'), '# Title', null],
      ['data.csv', MIME.csv, files.text('a,b\n1,2'), 'a,b', null],
    ];
    for (const [name, mime, bytes, expected, pages] of cases) {
      const doc = await upload(name, mime, bytes);
      expect(doc.status, name).toBe('ready');
      expect(doc.pageCount, name).toBe(pages);
      expect((await chunks(doc.id)).join('\n'), name).toContain(expected);
      const [row] = await app.db.query<{ text_key: string }>(
        `select text_key from public.document where id = $1`,
        [doc.id],
      );
      expect(new TextDecoder().decode(app.store.objects.get(row!.text_key))).toContain(expected);
    }
    expect(app.models.calls).toHaveLength(0); // no AI call for non-image files
  });

  it('US-019 TC-059 RULE-011 EC-020 25 MB is accepted, more is refused with the limit', async () => {
    const ok = await requestUpload({
      filename: 'big.pdf',
      mimeType: MIME.pdf,
      sizeBytes: 25 * 1024 * 1024,
      sha256: 'a'.repeat(64),
      purpose: 'context',
    });
    expect(ok.status).toBe(201);
    const upload = ((await ok.json()) as { upload: { uploadUrl: string; headers: Record<string, string> } })
      .upload;
    expect(upload.headers).toEqual({ 'Content-Type': MIME.pdf });
    expect(app.store.presigned.at(-1)).toMatchObject({
      contentLength: 25 * 1024 * 1024,
      contentType: MIME.pdf,
    });
    const tooBig = await requestUpload({
      filename: 'big.pdf',
      mimeType: MIME.pdf,
      sizeBytes: 25 * 1024 * 1024 + 1,
      sha256: 'b'.repeat(64),
      purpose: 'context',
    });
    expect(tooBig.status).toBe(422);
    const problem = (await tooBig.json()) as { code: string; rule: string; detail: string };
    expect(problem).toMatchObject({ code: 'FILE_TOO_LARGE', rule: 'RULE-011' });
    expect(problem.detail).toContain('25 MB');
  });

  it('US-019 TC-060 RULE-011 EC-021 unsupported, corrupt and protected files are rejected with the reason', async () => {
    const exe = await requestUpload({
      filename: 'setup.exe',
      mimeType: MIME.pdf,
      sizeBytes: 10,
      sha256: 'c'.repeat(64),
      purpose: 'context',
    });
    expect(exe.status).toBe(422);
    expect(((await exe.json()) as { code: string }).code).toBe('FILE_TYPE_NOT_ALLOWED');
    const zip = await requestUpload({
      filename: 'x.zip',
      mimeType: 'application/zip',
      sizeBytes: 10,
      sha256: 'd'.repeat(64),
      purpose: 'context',
    });
    expect(((await zip.json()) as { code: string }).code).toBe('FILE_TYPE_NOT_ALLOWED');

    const cases: [string, string, Uint8Array, string][] = [
      ['locked.pdf', MIME.pdf, files.pdf('secret', { encrypt: true }), 'FILE_PASSWORD_PROTECTED'],
      ['locked.docx', MIME.docx, files.encryptedOffice(), 'FILE_PASSWORD_PROTECTED'],
      ['broken.docx', MIME.docx, files.text('PK\u0003\u0004 not really a zip'), 'FILE_UNREADABLE'],
      ['broken.pdf', MIME.pdf, files.text('%PDF-1.4 garbage'), 'FILE_UNREADABLE'],
      ['fake.pdf', MIME.pdf, files.png(), 'FILE_TYPE_NOT_ALLOWED'],
      ['fake.png', MIME.png, files.pdf('x'), 'FILE_TYPE_NOT_ALLOWED'],
      ['binary.txt', MIME.txt, new Uint8Array([0x41, 0, 0x42]), 'FILE_TYPE_NOT_ALLOWED'],
      ['other.xlsx', MIME.xlsx, files.docx(['not a workbook']), 'FILE_UNREADABLE'],
    ];
    for (const [name, mime, bytes, reason] of cases) {
      const doc = await upload(name, mime, bytes);
      expect(doc.status, name).toBe('rejected');
      expect(doc.rejectionReason, name).toBe(reason);
    }
    // Rejected bytes are not kept.
    expect([...app.store.objects.keys()].filter((k) => k.startsWith('documents/'))).toEqual([]);
  });

  it('US-019 TC-060 the server re-checks the uploaded bytes against the declared hash and size', async () => {
    const bytes = files.text('original');
    const res = await requestUpload({
      filename: 'a.txt',
      mimeType: MIME.txt,
      sizeBytes: bytes.byteLength,
      sha256: files.sha256(bytes),
      purpose: 'context',
    });
    const { document } = (await res.json()) as { document: Doc };
    app.store.upload(app.store.presigned.at(-1)!.key, files.text('tampered'));
    await call(completeUpload, apiRequest('POST', `/documents/${document.id}/complete`, { cookie }), {
      documentId: document.id,
    });
    await app.settle();
    expect(await getDoc(document.id)).toMatchObject({
      status: 'rejected',
      rejectionReason: 'FILE_UNREADABLE',
    });
  });

  it('US-019 TC-061 EC-022 a file with no extractable text is marked before it is used', async () => {
    const doc = await upload('scan.pdf', MIME.pdf, files.pdf(null));
    expect(doc).toMatchObject({ status: 'no_text', noTextReason: 'SCANNED_UNREADABLE', pageCount: 1 });
    expect(await chunks(doc.id)).toEqual([]);
    const empty = await upload('empty.docx', MIME.docx, files.docx(['   ']));
    expect(empty).toMatchObject({ status: 'no_text', noTextReason: 'SCANNED_UNREADABLE' });
  });

  it('US-019 TC-062 EC-023 the same file uploaded again is reused, not stored twice', async () => {
    const bytes = files.pdf('Same file');
    const first = await upload('one.pdf', MIME.pdf, bytes, 'knowledge');
    const objects = app.store.objects.size;
    const presigned = app.store.presigned.length;
    const res = await requestUpload({
      filename: 'copy.pdf',
      mimeType: MIME.pdf,
      sizeBytes: bytes.byteLength,
      sha256: files.sha256(bytes),
      purpose: 'knowledge',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      document: Doc;
      duplicate: boolean;
      upload: unknown;
    };
    expect(body).toMatchObject({ duplicate: true, upload: null });
    expect(body.document.id).toBe(first.id);
    expect(body.document.filename).toBe('one.pdf'); // OQ-20: the existing file keeps its name
    expect(app.store.objects.size).toBe(objects);
    expect(app.store.presigned.length).toBe(presigned);
    const [count] = await app.db.query<{ n: number }>(`select count(*)::int as n from public.document`);
    expect(count!.n).toBe(1);
  });

  it('US-061 TC-217 EC-067 RULE-011 the same bytes as a chat attachment are stored separately; reused only in that chat', async () => {
    const bytes = files.pdf('Shared bytes');
    const knowledge = await upload('one.pdf', MIME.pdf, bytes, 'knowledge');
    const attached = await upload('one.pdf', MIME.pdf, bytes, 'context');
    expect(attached.id).not.toBe(knowledge.id);
    const again = await requestUpload({
      filename: 'again.pdf',
      mimeType: MIME.pdf,
      sizeBytes: bytes.byteLength,
      sha256: files.sha256(bytes),
      purpose: 'context',
    });
    expect(again.status).toBe(200);
    expect(((await again.json()) as { document: Doc }).document.id).toBe(attached.id);
    const otherThread = randomUUID();
    await app.db.query(`insert into public.thread (id, account_id, title) values ($1, $2, 'Other')`, [
      otherThread,
      app.owner.accountId,
    ]);
    const elsewhere = await requestUpload({
      filename: 'again.pdf',
      mimeType: MIME.pdf,
      sizeBytes: bytes.byteLength,
      sha256: files.sha256(bytes),
      purpose: 'context',
      threadId: otherThread,
    });
    expect(elsewhere.status).toBe(201);
  });

  it('US-019 an unfinished upload of the same bytes gets a fresh slot; complete needs the file', async () => {
    const bytes = files.text('later');
    const body = {
      filename: 'l.txt',
      mimeType: MIME.txt,
      sizeBytes: bytes.byteLength,
      sha256: files.sha256(bytes),
      purpose: 'context',
    };
    const first = (await (await requestUpload(body)).json()) as { document: Doc };
    const early = await call(
      completeUpload,
      apiRequest('POST', `/documents/${first.document.id}/complete`, { cookie }),
      {
        documentId: first.document.id,
      },
    );
    expect(early.status).toBe(409);
    const again = await requestUpload(body);
    expect(again.status).toBe(201);
    expect(((await again.json()) as { document: Doc }).document.id).toBe(first.document.id);
    const doc = await upload('l.txt', MIME.txt, bytes);
    expect(doc.status).toBe('ready');
    const twice = await call(
      completeUpload,
      apiRequest('POST', `/documents/${doc.id}/complete`, { cookie }),
      {
        documentId: doc.id,
      },
    );
    expect(twice.status).toBe(409);
  });

  it('US-019 the upload-url request is idempotent', async () => {
    const key = randomUUID();
    const body = {
      filename: 'i.txt',
      mimeType: MIME.txt,
      sizeBytes: 3,
      sha256: 'e'.repeat(64),
      purpose: 'context',
    };
    const a = (await (await requestUpload(body, key)).json()) as { document: Doc };
    const b = (await (await requestUpload(body, key)).json()) as { document: Doc };
    expect(b.document.id).toBe(a.document.id);
    const reused = await requestUpload({ ...body, filename: 'j.txt' }, key);
    expect(((await reused.json()) as { code: string }).code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('US-005 FR-016 RULE-012 the transfer notice is needed before the first upload', async () => {
    await app.db.query(`delete from public.data_transfer_ack`);
    const res = await requestUpload({
      filename: 'n.txt',
      mimeType: MIME.txt,
      sizeBytes: 3,
      sha256: 'f'.repeat(64),
      purpose: 'context',
    });
    expect(res.status).toBe(428);
    expect(((await res.json()) as { code: string }).code).toBe('TRANSFER_NOTICE_REQUIRED');
  });

  it('US-019 validation errors are 400', async () => {
    const res = await requestUpload({
      filename: 'a.txt',
      mimeType: MIME.txt,
      sizeBytes: 3,
      sha256: 'XYZ',
      purpose: 'context',
    });
    expect(res.status).toBe(400);
    const missing = await call(getDocument, apiRequest('GET', `/documents/${randomUUID()}`, { cookie }), {
      documentId: randomUUID(),
    });
    expect(missing.status).toBe(404);
  });
});

describe('US-019 RULE-073 image text only with a vision-capable model', () => {
  it('US-019 TC-187 EC-062 without one, the image is stored as "no text extracted" with the reason', async () => {
    const doc = await upload('screenshot.png', MIME.png, files.png());
    expect(doc).toMatchObject({ status: 'no_text', noTextReason: 'MODEL_CANNOT_READ_IMAGES' });
    expect(app.models.calls).toHaveLength(0);
    const [row] = await app.db.query<{ storage_key: string }>(
      `select storage_key from public.document where id = $1`,
      [doc.id],
    );
    expect(app.store.objects.has(row!.storage_key)).toBe(true); // stored
  });

  it('US-019 TC-186 with one, the text is read by the model and becomes ready for agents', async () => {
    await app.db.query(`delete from public.ai_connection`);
    await app.db.query(`delete from public.data_transfer_ack`);
    await addConnection(['vision-model-1']);
    app.models.use({ chunks: ['Clause 4: payment within 30 days.'] });
    const doc = await upload('contract-page.jpg', MIME.jpg, files.jpeg());
    expect(doc).toMatchObject({ status: 'ready', pageCount: 1 });
    expect(await chunks(doc.id)).toEqual(['Clause 4: payment within 30 days.']);
    expect(app.models.calls[0]?.images).toBe(1);
    const [usage] = await app.db.query<{ job_kind: string }>(
      `select job_kind from public.ai_usage order by created_at desc limit 1`,
    );
    expect(usage?.job_kind).toBe('document_image_text');
  });

  it('US-019 an image with no readable text, or a failed model call, is reported', async () => {
    await app.db.query(`delete from public.ai_connection`);
    await app.db.query(`delete from public.data_transfer_ack`);
    await addConnection(['vision-model-1']);
    app.models.use({ chunks: ['NO_TEXT'] });
    expect(await upload('photo.png', MIME.png, files.png())).toMatchObject({
      status: 'no_text',
      noTextReason: 'SCANNED_UNREADABLE',
    });
    app.models.use({ status: 400 });
    const failed = await upload('other.jpg', MIME.jpg, new Uint8Array([...files.jpeg(), 1]));
    expect(failed.status).toBe('failed');
  });
});

describe('US-019 RULE-064 document list and Trash (API-049, API-050, API-106, API-107)', () => {
  it('US-019 a trashed document leaves the list, is restorable for 30 days, then deleted with its files', async () => {
    const doc = await upload('keep.txt', MIME.txt, files.text('Keep me'), 'knowledge');
    const list = async () =>
      (
        (await (await call(listDocuments, apiRequest('GET', '/documents?limit=10', { cookie }))).json()) as {
          items: Doc[];
        }
      ).items.map((d) => d.id);
    expect(await list()).toEqual([doc.id]);
    const del = await call(trashDocument, apiRequest('DELETE', `/documents/${doc.id}`, { cookie }), {
      documentId: doc.id,
    });
    expect(del.status).toBe(204);
    expect(await list()).toEqual([]);
    const trash = (await (await call(listTrash, apiRequest('GET', '/trash', { cookie }))).json()) as {
      items: { type: string; id: string; title: string }[];
    };
    expect(trash.items).toContainEqual(
      expect.objectContaining({ type: 'document', id: doc.id, title: 'keep.txt' }),
    );
    const restore = await call(
      restoreItem,
      apiRequest('POST', `/trash/document/${doc.id}/restore`, { cookie }),
      {
        itemType: 'document',
        itemId: doc.id,
      },
    );
    expect(restore.status).toBe(204);
    expect(await list()).toEqual([doc.id]);

    await call(trashDocument, apiRequest('DELETE', `/documents/${doc.id}`, { cookie }), {
      documentId: doc.id,
    });
    // 31 days in the Trash (purge_at follows trashed_at, RULE-064).
    await app.db.query(
      `update public.document set trashed_at = $2::timestamptz - interval '31 days' where id = $1`,
      [doc.id, app.clock.now()],
    );
    const late = await call(
      restoreItem,
      apiRequest('POST', `/trash/document/${doc.id}/restore`, { cookie }),
      {
        itemType: 'document',
        itemId: doc.id,
      },
    );
    expect(late.status).toBe(410);
    expect([...app.store.objects.keys()].filter((k) => k.includes(doc.id))).toEqual([]);
    const notes = await call(
      restoreItem,
      apiRequest('POST', `/trash/note/${randomUUID()}/restore`, { cookie }),
      {
        itemType: 'note',
        itemId: randomUUID(),
      },
    );
    expect(notes.status).toBe(404);
  });
});
