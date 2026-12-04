import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { DELETE as trashDocument } from '@/app/api/v1/documents/[documentId]/route';
import { POST as completeUpload } from '@/app/api/v1/documents/[documentId]/complete/route';
import { GET as listDocuments } from '@/app/api/v1/documents/route';
import { POST as uploadUrl } from '@/app/api/v1/documents/upload-url/route';
import { POST as fromDocument } from '@/app/api/v1/kb/items/from-document/route';
import { POST as restoreItem } from '@/app/api/v1/trash/[itemType]/[itemId]/restore/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import { FAILED_REPLACEMENT_VISIBLE_MS, REPLACE_WAIT_MS, documentNameKey } from '@/modules/documents';

import * as files from '../support/files';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * ENH-005 (owner decision 2026-12-04, DEV-104): one live document per file name (case-insensitive, NFC,
 * trimmed); a second upload with the name gets 409 DOCUMENT_NAME_EXISTS and the owner chooses Replace or
 * Cancel. Replace keeps the old document until the new one is ready, then moves it and the knowledge stored
 * from it to the Trash in one transaction. The Trash does not hold names; restoring into a taken name is the
 * same 409, with `?replace=true`. US-019 / US-046 / US-012 (API-046, API-047, API-050, API-056, API-107).
 */
let app: TestApp;
let cookie: string;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const MD = 'text/markdown';

interface Doc {
  id: string;
  filename: string;
  status: string;
}

interface StartBody {
  document: Doc;
  duplicate: boolean;
  upload: { uploadUrl: string } | null;
}

interface NameProblem {
  status: number;
  code: string;
  detail: string;
  existingDocument: { id: string; filename: string };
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
  await app.settle();
  app.models.reset();
  app.store.reset();
  await app.db.query(`delete from public.proposal`);
  await app.db.query(`delete from public.kb_item`);
  await app.db.query(`delete from public.document`);
  await app.db.query(`delete from ops.job`);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from secure.secret`);
  await app.db.query(`delete from public.data_transfer_ack`);
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-primary-a9F2');
  await app.db.query(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now())`,
    [app.owner.accountId, secretId],
  );
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 1)`,
    [app.owner.accountId],
  );
});

function start(
  filename: string,
  bytes: Uint8Array,
  extra: { purpose?: 'context' | 'knowledge'; replaceDocumentId?: string } = {},
): Promise<Response> {
  return call(
    uploadUrl,
    apiRequest('POST', '/documents/upload-url', {
      cookie,
      headers: { 'idempotency-key': randomUUID() },
      body: {
        filename,
        mimeType: MD,
        sizeBytes: bytes.byteLength,
        sha256: files.sha256(bytes),
        purpose: extra.purpose ?? 'context',
        ...(extra.replaceDocumentId ? { replaceDocumentId: extra.replaceDocumentId } : {}),
      },
    }),
  );
}

/** PUT to storage (optionally other bytes than declared), complete, and let the extraction job run. */
async function finish(body: StartBody, bytes: Uint8Array): Promise<void> {
  app.store.upload(app.store.presigned.at(-1)!.key, bytes);
  const done = await call(
    completeUpload,
    apiRequest('POST', `/documents/${body.document.id}/complete`, { cookie }),
    { documentId: body.document.id },
  );
  expect(done.status).toBe(202);
  await app.settle();
}

/** The browser flow; returns the document id. */
async function upload(
  filename: string,
  bytes: Uint8Array,
  extra: { purpose?: 'context' | 'knowledge'; replaceDocumentId?: string } = {},
): Promise<string> {
  const res = await start(filename, bytes, extra);
  expect([200, 201]).toContain(res.status);
  const body = (await res.json()) as StartBody;
  expect(contractErrors('UploadUrlResponse', body)).toEqual([]);
  if (body.upload) await finish(body, bytes);
  return body.document.id;
}

async function expectNameExists(res: Response, existing: { id: string; filename: string }): Promise<void> {
  expect(res.status).toBe(409);
  const problem = (await res.json()) as NameProblem;
  expect(problem.code).toBe('DOCUMENT_NAME_EXISTS');
  expect(problem.existingDocument).toEqual(existing);
  expect(problem.detail).toContain(existing.filename);
}

const docs = () =>
  app.db.query<{ id: string; filename: string; status: string; trashed: boolean }>(
    `select id, filename, status, trashed_at is not null as trashed from public.document
     where account_id = $1 order by created_at, id`,
    [app.owner.accountId],
  );
const live = async () => (await docs()).filter((d) => !d.trashed);
const kbRows = () =>
  app.db.query<{ body: string; source_ref: string; trashed: boolean; trashed_at: Date | null }>(
    `select body, source_ref, trashed_at is not null as trashed, trashed_at from public.kb_item order by body`,
  );

function restore(id: string, replace = false): Promise<Response> {
  const query = replace ? '?replace=true' : '';
  return call(restoreItem, apiRequest('POST', `/trash/document/${id}/restore${query}`, { cookie }), {
    itemType: 'document',
    itemId: id,
  });
}

async function trash(id: string): Promise<void> {
  const res = await call(trashDocument, apiRequest('DELETE', `/documents/${id}`, { cookie }), {
    documentId: id,
  });
  expect(res.status).toBe(204);
}

async function addToKnowledge(documentId: string): Promise<void> {
  const res = await call(
    fromDocument,
    apiRequest('POST', '/kb/items/from-document', {
      cookie,
      headers: { 'idempotency-key': randomUUID() },
      body: { documentId, scope: 'shared' },
    }),
  );
  expect(res.status).toBe(202);
  await app.settle();
}

describe('ENH-005 one live document per file name (API-046)', () => {
  it('ENH-005 the name key is NFC, trimmed and case-insensitive', () => {
    expect(documentNameKey('BA_SKILL.md')).toBe(documentNameKey('ba_skill.md'));
    expect(documentNameKey('  Notes.md ')).toBe(documentNameKey('notes.md'));
    // "é" as one code point (NFC) and as "e" + combining acute (NFD).
    expect(documentNameKey('résumé.md')).toBe(documentNameKey('résumé.md'));
    expect(documentNameKey('ملف.md')).toBe(documentNameKey('ملف.md'));
    expect(documentNameKey('a.md')).not.toBe(documentNameKey('b.md'));
  });

  it('ENH-005 a second upload with the same name (any case, NFC) is refused with 409 and the existing document', async () => {
    const first = await upload('BA_SKILL.md', files.text('# One\n\nFirst version'));
    for (const name of ['BA_SKILL.md', 'ba_skill.md', ' Ba_Skill.MD']) {
      await expectNameExists(await start(name, files.text(`other bytes for ${name}`)), {
        id: first,
        filename: 'BA_SKILL.md',
      });
    }
    const id = await upload('résumé.md', files.text('cv'));
    await expectNameExists(await start('résumé.md', files.text('cv 2')), {
      id,
      filename: 'résumé.md',
    });
    // Nothing was created and no upload URL was issued for the refused requests.
    expect(await live()).toHaveLength(2);
    expect(app.store.presigned).toHaveLength(2);
  });

  it('ENH-005 EC-023 the identical file uploaded again is still reused (no name is claimed)', async () => {
    const bytes = files.text('Same bytes');
    const first = await upload('same.md', bytes);
    const res = await start('same.md', bytes);
    expect(res.status).toBe(200);
    expect(((await res.json()) as StartBody).document.id).toBe(first);
  });

  it('ENH-005 a document in the Trash does not hold its name', async () => {
    const old = await upload('plan.md', files.text('old plan'));
    await trash(old);
    const fresh = await upload('PLAN.md', files.text('new plan'));
    expect(await live()).toEqual([
      expect.objectContaining({ id: fresh, filename: 'PLAN.md', status: 'ready' }),
    ]);
  });

  it('ENH-005 two uploads of the same name at the same time: exactly one gets an upload URL', async () => {
    const [a, b] = await Promise.all([
      start('race.md', files.text('race A')),
      start('RACE.md', files.text('race B')),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect(await live()).toHaveLength(1);
  });

  it('ENH-005 replaceDocumentId of another account, another name, or a trashed document is refused', async () => {
    const mine = await upload('mine.md', files.text('mine'));
    const other = await upload('other.md', files.text('other'));
    const [account] = await app.db.query<{ id: string }>(
      `insert into public.account (name) values ('Other') returning id`,
    );
    const foreign = randomUUID();
    await app.db.query(
      `insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, status)
       values ($1, $2, $3, 'mine.md', 'text/markdown', 4, 'documents/x', 'ready')`,
      [foreign, account!.id, 'f'.repeat(64)],
    );
    for (const replaceDocumentId of [foreign, other, randomUUID()]) {
      const res = await start('mine.md', files.text(`v2 ${replaceDocumentId}`), { replaceDocumentId });
      expect(res.status).toBe(409);
      expect(((await res.json()) as { code: string }).code).toBe('CONFLICT');
    }
    await trash(mine);
    const res = await start('mine.md', files.text('v3'), { replaceDocumentId: mine });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe('CONFLICT');
    expect((await docs()).filter((d) => d.filename === 'mine.md')).toHaveLength(1);
    await app.db.query(`delete from public.document where account_id = $1`, [account!.id]);
    await app.db.query(`delete from public.account where id = $1`, [account!.id]);
  });
});

describe('ENH-005 Replace (API-046 replaceDocumentId)', () => {
  it('ENH-005 the old document stays until the new one is ready, then it and its knowledge go to the Trash together', async () => {
    const oldBytes = files.text('Annual leave is thirty working days.');
    const old = await upload('policy.md', oldBytes, { purpose: 'knowledge' });
    await addToKnowledge(old);
    expect(await kbRows()).toEqual([expect.objectContaining({ source_ref: 'policy.md', trashed: false })]);
    // An item from another file is not touched.
    await upload('other.md', files.text('Remote work needs approval.'), { purpose: 'knowledge' });
    await addToKnowledge((await live()).find((d) => d.filename === 'other.md')!.id);

    const newBytes = files.text('Annual leave is twenty-five working days.');
    const res = await start('Policy.md', newBytes, { replaceDocumentId: old });
    expect(res.status).toBe(201);
    const body = (await res.json()) as StartBody;
    // Uploading: both are live, the old one still holds the name and its knowledge.
    expect((await live()).map((d) => d.id)).toEqual(expect.arrayContaining([old, body.document.id]));
    await expectNameExists(await start('policy.md', files.text('third')), { id: old, filename: 'policy.md' });
    expect((await kbRows()).every((r) => !r.trashed)).toBe(true);

    await finish(body, newBytes);
    const after = await docs();
    expect(after.find((d) => d.id === old)).toMatchObject({ trashed: true });
    expect(after.find((d) => d.id === body.document.id)).toMatchObject({ trashed: false, status: 'ready' });
    const items = await kbRows();
    const policy = items.find((r) => r.source_ref === 'policy.md')!;
    expect(policy.trashed).toBe(true);
    expect(items.find((r) => r.source_ref === 'other.md')).toMatchObject({ trashed: false });
    // One transaction: the document and its items have the same Trash time.
    const [doc] = await app.db.query<{ trashed_at: Date }>(
      `select trashed_at from public.document where id = $1`,
      [old],
    );
    expect(new Date(policy.trashed_at!).toISOString()).toBe(new Date(doc!.trashed_at).toISOString());
    // The replacement job is done; the new document now holds the name.
    const jobs = await app.db.query<{ status: string }>(
      `select status from ops.job where kind = 'document.replace'`,
    );
    expect(jobs.map((j) => j.status)).toEqual(['cancelled']);
    await expectNameExists(await start('POLICY.md', files.text('fourth')), {
      id: body.document.id,
      filename: 'Policy.md',
    });
    const list = (await (
      await call(listDocuments, apiRequest('GET', '/documents?limit=10', { cookie }))
    ).json()) as { items: Doc[] };
    expect(list.items.filter((d) => documentNameKey(d.filename) === 'policy.md')).toHaveLength(1);
  });

  it('ENH-005 the replaced knowledge is trashed in the same transaction as the document (rolled back together)', async () => {
    const old = await upload('atomic.md', files.text('Probation lasts ninety days.'), {
      purpose: 'knowledge',
    });
    await addToKnowledge(old);
    // A failing Knowledge Base update makes the whole replacement roll back: nothing is trashed.
    await app.db.query(`create or replace function public.enh005_fail() returns trigger language plpgsql as
      $$ begin raise exception 'ENH005_TEST'; end $$`);
    await app.db.query(`create trigger enh005_fail before update of trashed_at on public.kb_item
      for each row execute function public.enh005_fail()`);
    try {
      const bytes = files.text('Probation lasts sixty days.');
      const body = (await (await start('atomic.md', bytes, { replaceDocumentId: old })).json()) as StartBody;
      app.store.upload(app.store.presigned.at(-1)!.key, bytes);
      await call(completeUpload, apiRequest('POST', `/documents/${body.document.id}/complete`, { cookie }), {
        documentId: body.document.id,
      });
      await app.settle();
      expect((await docs()).find((d) => d.id === old)).toMatchObject({ trashed: false });
      expect((await kbRows()).every((r) => !r.trashed)).toBe(true);
      expect((await docs()).find((d) => d.id === body.document.id)).toMatchObject({ status: 'processing' });
    } finally {
      await app.db.query(`drop trigger enh005_fail on public.kb_item`);
      await app.db.query(`drop function public.enh005_fail()`);
    }
  });

  it('ENH-005 a rejected new upload leaves the old document and its knowledge untouched', async () => {
    const old = await upload('contract.md', files.text('Payment within thirty days.'), {
      purpose: 'knowledge',
    });
    await addToKnowledge(old);
    const declared = files.text('Payment within sixty days.');
    const body = (await (
      await start('contract.md', declared, { replaceDocumentId: old })
    ).json()) as StartBody;
    await finish(body, files.text('tampered bytes')); // hash mismatch: rejected
    expect((await docs()).find((d) => d.id === body.document.id)).toMatchObject({ status: 'rejected' });
    expect((await docs()).find((d) => d.id === old)).toMatchObject({ trashed: false, status: 'ready' });
    expect((await kbRows()).every((r) => !r.trashed)).toBe(true);
    // A minute later the failed upload is cleared away (to the Trash); the old one keeps the name.
    app.clock.advance(FAILED_REPLACEMENT_VISIBLE_MS + 1_000);
    await app.tick();
    expect((await docs()).find((d) => d.id === body.document.id)).toMatchObject({ trashed: true });
    expect(await live()).toEqual([expect.objectContaining({ id: old })]);
    expect((await kbRows()).every((r) => !r.trashed)).toBe(true);
  });

  it('ENH-005 a replacement that is never uploaded expires; the old document stays', async () => {
    const old = await upload('report.md', files.text('Q3 report'));
    const res = await start('report.md', files.text('Q4 report'), { replaceDocumentId: old });
    const body = (await res.json()) as StartBody;
    app.clock.advance(REPLACE_WAIT_MS + 1_000);
    await app.tick();
    cookie = await signInOwner(app); // the session idled out during the hour
    expect((await docs()).find((d) => d.id === body.document.id)).toMatchObject({ trashed: true });
    expect(await live()).toEqual([expect.objectContaining({ id: old, status: 'ready' })]);
    await expectNameExists(await start('report.md', files.text('Q4 again')), {
      id: old,
      filename: 'report.md',
    });
  });

  it('ENH-005 DEF-029 replacing a file "as knowledge" adds its sections; they are not skipped as already stored', async () => {
    const section = 'Laptops are returned to the IT desk on the final day.';
    const old = await upload('it.md', files.text(section), { purpose: 'knowledge' });
    await addToKnowledge(old);
    expect((await kbRows()).filter((r) => !r.trashed).map((r) => r.body)).toEqual([section]);
    // The new file has the same section (same content hash, same file name) plus a new one.
    const added = 'Phones are returned to the IT desk as well.';
    const fresh = await upload('it.md', files.text(`${section}\n\n${added}`), {
      purpose: 'knowledge',
      replaceDocumentId: old,
    });
    await addToKnowledge(fresh);
    const items = await kbRows();
    expect(items.filter((r) => r.trashed).map((r) => r.body)).toEqual([section]);
    const kept = items.filter((r) => !r.trashed).map((r) => r.body);
    expect(kept.join('\n')).toContain(section);
    expect(kept.join('\n')).toContain(added);
    const [proposals] = await app.db.query<{ n: number }>(`select count(*)::int as n from public.proposal`);
    expect(proposals!.n).toBe(0);
  });

  it('ENH-005 EC-023 replacing with a stored copy from the Trash finishes at once', async () => {
    const bytesA = files.text('version A');
    const a = await upload('doc.md', bytesA);
    await trash(a);
    const b = await upload('doc.md', files.text('version B'));
    // The same bytes as A, sent with the same name: the stored copy (named doc.md) comes back from the Trash.
    const res = await start('doc.md', bytesA);
    await expectNameExists(res, { id: b, filename: 'doc.md' });
    const replaced = await start('doc.md', bytesA, { replaceDocumentId: b });
    expect(replaced.status).toBe(200);
    expect((await replaced.json()) as StartBody).toMatchObject({ duplicate: true, document: { id: a } });
    expect(await live()).toEqual([expect.objectContaining({ id: a })]);
    expect((await docs()).find((d) => d.id === b)).toMatchObject({ trashed: true });
  });
});

describe('ENH-005 restore from the Trash (API-107)', () => {
  it('ENH-005 restoring into a name now taken is refused with 409; with replace the live one goes to the Trash with its knowledge', async () => {
    const a = await upload('notes.md', files.text('Old notes about travel expenses.'), {
      purpose: 'knowledge',
    });
    await trash(a);
    const b = await upload('Notes.md', files.text('New notes about receipts.'), { purpose: 'knowledge' });
    await addToKnowledge(b);
    await expectNameExists(await restore(a), { id: b, filename: 'Notes.md' });
    expect((await docs()).find((d) => d.id === a)).toMatchObject({ trashed: true });

    const ok = await restore(a, true);
    expect(ok.status).toBe(204);
    expect(await live()).toEqual([expect.objectContaining({ id: a, filename: 'notes.md' })]);
    expect((await docs()).find((d) => d.id === b)).toMatchObject({ trashed: true });
    expect(await kbRows()).toEqual([expect.objectContaining({ source_ref: 'Notes.md', trashed: true })]);
  });

  it('ENH-005 restore without a conflict works as before; replace=true is harmless', async () => {
    const a = await upload('alone.md', files.text('alone'));
    await trash(a);
    expect((await restore(a, true)).status).toBe(204);
    expect(await live()).toEqual([expect.objectContaining({ id: a })]);
  });

  it('ENH-005 an upload and a restore of the same name at the same time: only one succeeds', async () => {
    const a = await upload('same-time.md', files.text('first'));
    await trash(a);
    const [restored, started] = await Promise.all([restore(a), start('SAME-TIME.md', files.text('second'))]);
    expect([restored.status, started.status].filter((s) => s === 409)).toHaveLength(1);
    expect(await live()).toHaveLength(1);
  });
});
