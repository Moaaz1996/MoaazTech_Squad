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
 * ENH-005 (owner decisions 2026-12-04, DEV-104): one live knowledge file per file name (case-insensitive, NFC,
 * trimmed); a second upload as knowledge with the name gets 409 DOCUMENT_NAME_EXISTS and the owner chooses
 * Replace or Cancel. Replace keeps the old file until the new one is ready, then moves only the old file to the
 * Trash: knowledge only grows, so its Knowledge Base items stay and the new file's sections go through DEF-029
 * (unchanged parts skipped) and RULE-020 (changed parts proposed). Chat attachments (`context`) may use any
 * name. The Trash does not hold names; restoring into a taken name is the same 409, with `?replace=true`.
 * US-019 / US-046 / US-012 (API-046, API-047, API-050, API-056, API-107).
 */
let app: TestApp;
let cookie: string;
/** CR-009 (RULE-074): chat attachments (`context`) belong to a conversation. */
let threadId: string;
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
  await app.db.query(`delete from public.thread`);
  threadId = randomUUID();
  await app.db.query(`insert into public.thread (id, account_id, title) values ($1, $2, 'Files')`, [
    threadId,
    app.owner.accountId,
  ]);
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
        purpose: extra.purpose ?? 'knowledge',
        ...(extra.purpose === 'context' ? { threadId } : {}),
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
  app.db.query<{
    body: string;
    source_ref: string;
    source_document_id: string | null;
    trashed: boolean;
    trashed_at: Date | null;
  }>(
    `select body, source_ref, source_document_id, trashed_at is not null as trashed, trashed_at from public.kb_item
     order by body`,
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

  it('TC-225 ENH-005 a second upload with the same name (any case, NFC) is refused with 409 and the existing document', async () => {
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

  it('TC-290 EC-087 EC-023 DEF-032 the identical file under its own name asks first; Replace re-processes nothing', async () => {
    const bytes = files.text('Same bytes');
    const first = await upload('QA-notes.md', bytes);
    await addToKnowledge(first);
    const rowsBefore = await app.db.query(`select * from public.document order by id`);
    const itemsBefore = await kbRows();
    const aiCalls = app.models.calls.length;
    const urls = app.store.presigned.length;
    const jobsBefore = await app.db.query(`select id from ops.job order by id`);

    // 1: the question comes first, with no upload URL.
    await expectNameExists(await start('QA-notes.md', bytes), { id: first, filename: 'QA-notes.md' });
    expect(app.store.presigned).toHaveLength(urls);
    // 3: Replace finishes at once on the same document.
    const replaced = await start('QA-notes.md', bytes, { replaceDocumentId: first });
    expect(replaced.status).toBe(200);
    expect((await replaced.json()) as StartBody).toMatchObject({
      duplicate: true,
      upload: null,
      document: { id: first, filename: 'QA-notes.md' },
    });
    expect(await app.db.query(`select * from public.document order by id`)).toEqual(rowsBefore);
    expect(await kbRows()).toEqual(itemsBefore);
    expect(await app.db.query(`select id from ops.job order by id`)).toEqual(jobsBefore);
    expect(app.models.calls).toHaveLength(aiCalls);
    expect(app.store.presigned).toHaveLength(urls);

    // 4: a different letter case: the same file, now spelled as sent.
    await expectNameExists(await start('qa-notes.md', bytes), { id: first, filename: 'QA-notes.md' });
    const respelled = await start('qa-notes.md', bytes, { replaceDocumentId: first });
    expect(respelled.status).toBe(200);
    expect(await live()).toEqual([expect.objectContaining({ id: first, filename: 'qa-notes.md' })]);
    expect(await kbRows()).toEqual(itemsBefore);
    expect((await docs()).every((d) => !d.trashed)).toBe(true);
    // The same content under another, free name is still reused under its own name (EC-023).
    const other = await start('copy.md', bytes);
    expect(other.status).toBe(200);
    expect(((await other.json()) as StartBody).document.id).toBe(first);
  });

  it('TC-231 ENH-005 a document in the Trash does not hold its name', async () => {
    const old = await upload('plan.md', files.text('old plan'));
    await trash(old);
    const fresh = await upload('PLAN.md', files.text('new plan'));
    expect(await live()).toEqual([
      expect.objectContaining({ id: fresh, filename: 'PLAN.md', status: 'ready' }),
    ]);
  });

  it('TC-230 ENH-005 two uploads of the same name at the same time: exactly one gets an upload URL', async () => {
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
      `insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, status, purpose)
       values ($1, $2, $3, 'mine.md', 'text/markdown', 4, 'documents/x', 'ready', 'knowledge')`,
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

  it('ENH-005 chat attachments (context) may use any name: not refused, not blocking', async () => {
    const knowledge = await upload('shared-name.md', files.text('knowledge version'));
    const a = await upload('SHARED-NAME.md', files.text('attachment one'), { purpose: 'context' });
    const b = await upload('shared-name.md', files.text('attachment two'), { purpose: 'context' });
    expect(new Set([knowledge, a, b]).size).toBe(3);
    expect(await live()).toHaveLength(3);
    // An attachment does not hold the name for a knowledge file either.
    const solo = await upload('only-attached.md', files.text('attached first'), { purpose: 'context' });
    const k2 = await upload('only-attached.md', files.text('knowledge later'));
    expect(solo).not.toBe(k2);
  });

  it('US-061 TC-217 EC-067 an attachment uploaded again as knowledge is a separate knowledge file', async () => {
    const bytes = files.text('attachment bytes');
    const attached = await upload('memo.md', bytes, { purpose: 'context' });
    // CR-009 (RULE-011, RULE-074): reuse stays within one kind of file.
    const res = await start('memo.md', bytes);
    expect(res.status).toBe(201);
    const knowledge = ((await res.json()) as StartBody).document.id;
    expect(knowledge).not.toBe(attached);
    const kinds = await app.db.query<{ id: string; purpose: string }>(
      `select id, purpose from public.document where id in ($1, $2)`,
      [attached, knowledge],
    );
    expect(Object.fromEntries(kinds.map((k) => [k.id, k.purpose]))).toEqual({
      [attached]: 'context',
      [knowledge]: 'knowledge',
    });
  });
});

describe('ENH-005 Replace (API-046 replaceDocumentId)', () => {
  it('ENH-005 the old file stays until the new one is ready, then only the file goes to the Trash; its knowledge stays', async () => {
    const old = await upload('policy.md', files.text('Annual leave is thirty working days.'));
    await addToKnowledge(old);
    expect(await kbRows()).toEqual([expect.objectContaining({ source_ref: 'policy.md', trashed: false })]);

    const newBytes = files.text('Annual leave is twenty-five working days.');
    const res = await start('Policy.md', newBytes, { replaceDocumentId: old });
    expect(res.status).toBe(201);
    const body = (await res.json()) as StartBody;
    // Uploading: both are live, the old one still holds the name.
    expect((await live()).map((d) => d.id)).toEqual(expect.arrayContaining([old, body.document.id]));
    await expectNameExists(await start('policy.md', files.text('third')), { id: old, filename: 'policy.md' });

    await finish(body, newBytes);
    const after = await docs();
    expect(after.find((d) => d.id === old)).toMatchObject({ trashed: true });
    expect(after.find((d) => d.id === body.document.id)).toMatchObject({ trashed: false, status: 'ready' });
    // Knowledge only grows: the items added from the old file stay live and now belong to the new file
    // (CR-009 RULE-077, D-4); the new file's changed section is added by itself (RULE-074, RULE-020).
    const items = await kbRows();
    expect(items).toContainEqual(
      expect.objectContaining({ body: 'Annual leave is thirty working days.', trashed: false }),
    );
    expect(items.every((i) => i.source_document_id === body.document.id && !i.trashed)).toBe(true);
    // The replacement job is done; the new file now holds the name.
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

  it('ENH-005 DEF-029 RULE-020 a new version with 1 changed and 3 unchanged sections: unchanged skipped, changed proposed, old items stay', async () => {
    const sections = [0, 1, 2, 3].map(section);
    const old = await upload('handbook.md', files.text(sections.join('\n\n')));
    await addToKnowledge(old);
    const before = await kbRows();
    expect(before).toHaveLength(4);
    // Section 2 changes its first words; sections 0, 1 and 3 are identical.
    const changed = sections[2]!.replace(/^(\S+ \S+ \S+)/u, 'revised wording here');
    expect(changed).not.toBe(sections[2]);
    const next = [sections[0], sections[1], changed, sections[3]].join('\n\n');
    const fresh = await upload('handbook.md', files.text(next), { replaceDocumentId: old });
    expect((await docs()).find((d) => d.id === old)).toMatchObject({ trashed: true });
    await addToKnowledge(fresh);

    const after = await kbRows();
    // No new items for the unchanged sections (DEF-029 skip); the old items are all still live.
    expect(after).toHaveLength(4);
    expect(after.every((r) => !r.trashed)).toBe(true);
    // The changed section is a near-duplicate of the old section 2: a proposal for the owner (RULE-020).
    const proposals = await app.db.query<{ text: string; flag: string; related: string }>(
      `select p.text, p.flag, k.body as related from public.proposal p
       join public.kb_item k on k.id = p.related_kb_item_id`,
    );
    expect(proposals).toEqual([{ text: changed, flag: 'duplicate', related: sections[2] }]);
  });

  it('TC-227 ENH-005 a rejected new upload leaves the old file and its knowledge untouched', async () => {
    const old = await upload('contract.md', files.text('Payment within thirty days.'));
    await addToKnowledge(old);
    const declared = files.text('Payment within sixty days.');
    const body = (await (
      await start('contract.md', declared, { replaceDocumentId: old })
    ).json()) as StartBody;
    await finish(body, files.text('tampered bytes')); // hash mismatch: rejected
    expect((await docs()).find((d) => d.id === body.document.id)).toMatchObject({ status: 'rejected' });
    expect((await docs()).find((d) => d.id === old)).toMatchObject({ trashed: false, status: 'ready' });
    // A minute later the failed upload is cleared away (to the Trash); the old one keeps the name.
    app.clock.advance(FAILED_REPLACEMENT_VISIBLE_MS + 1_000);
    await app.tick();
    expect((await docs()).find((d) => d.id === body.document.id)).toMatchObject({ trashed: true });
    expect(await live()).toEqual([expect.objectContaining({ id: old })]);
    expect((await kbRows()).every((r) => !r.trashed)).toBe(true);
  });

  it('TC-228 ENH-005 a replacement that ends as "no text extracted" still completes the replace', async () => {
    const old = await upload('scan.md', files.text('Typed text version.'));
    const blank = files.text('   ');
    const body = (await (await start('scan.md', blank, { replaceDocumentId: old })).json()) as StartBody;
    await finish(body, blank);
    expect((await docs()).find((d) => d.id === body.document.id)).toMatchObject({ status: 'no_text' });
    expect((await docs()).find((d) => d.id === old)).toMatchObject({ trashed: true });
  });

  it('TC-227 ENH-005 a replacement that is never uploaded expires; the old file stays', async () => {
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

describe('CR-014 Replace with content that is already stored (DEF-032)', () => {
  it('TC-292 EC-088 a taken name with the content of another live file: Replace changes nothing and names that file', async () => {
    const bytesA = files.text('Content of a.');
    const a = await upload('a.md', bytesA);
    const b = await upload('b.md', files.text('Content of b.'));
    await addToKnowledge(a);
    await addToKnowledge(b);
    const itemsBefore = await kbRows();
    const rowsBefore = await app.db.query(`select * from public.document order by id`);
    await expectNameExists(await start('b.md', bytesA), { id: b, filename: 'b.md' });
    const res = await start('b.md', bytesA, { replaceDocumentId: b });
    expect(res.status).toBe(200);
    expect((await res.json()) as StartBody).toMatchObject({
      duplicate: true,
      upload: null,
      document: { id: a, filename: 'a.md' },
    });
    expect(await app.db.query(`select * from public.document order by id`)).toEqual(rowsBefore);
    expect(await kbRows()).toEqual(itemsBefore);
  });

  it('TC-293 EC-089 RULE-064 a taken name with the content of a file in the Trash: it comes back under the new name', async () => {
    const oldBytes = files.text('Old plan details.');
    const old = await upload('old-plan.md', oldBytes);
    await addToKnowledge(old);
    await trash(old);
    const plan = await upload('plan.md', files.text('Current plan details.'));
    await addToKnowledge(plan);
    const urls = app.store.presigned.length;
    await expectNameExists(await start('plan.md', oldBytes), { id: plan, filename: 'plan.md' });
    const res = await start('plan.md', oldBytes, { replaceDocumentId: plan });
    expect(res.status).toBe(200);
    expect((await res.json()) as StartBody).toMatchObject({
      duplicate: true,
      upload: null,
      document: { id: old, filename: 'plan.md' },
    });
    expect(app.store.presigned).toHaveLength(urls);
    expect(await live()).toEqual([expect.objectContaining({ id: old, filename: 'plan.md' })]);
    expect((await docs()).find((d) => d.id === plan)).toMatchObject({ trashed: true });
    const items = await kbRows();
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.source_document_id === old && !i.trashed)).toBe(true);
  });

  it('TC-294 an unfinished upload of the same file is reopened without a question', async () => {
    const bytes = files.text('Never sent the first time.');
    const first = await start('notes.md', bytes);
    expect(first.status).toBe(201);
    const firstBody = (await first.json()) as StartBody;
    const again = await start('notes.md', bytes);
    expect(again.status).toBe(201);
    const body = (await again.json()) as StartBody;
    expect(body.document.id).toBe(firstBody.document.id);
    await finish(body, bytes);
    expect(await live()).toEqual([
      expect.objectContaining({ id: body.document.id, filename: 'notes.md', status: 'ready' }),
    ]);
  });
});

describe('ENH-005 restore from the Trash (API-107)', () => {
  it('TC-229 ENH-005 restoring into a name now taken is refused with 409; with replace only the live file goes to the Trash', async () => {
    const a = await upload('notes.md', files.text('Old notes about travel expenses.'));
    await trash(a);
    const b = await upload('Notes.md', files.text('New notes about receipts.'));
    await addToKnowledge(b);
    await expectNameExists(await restore(a), { id: b, filename: 'Notes.md' });
    expect((await docs()).find((d) => d.id === a)).toMatchObject({ trashed: true });

    const ok = await restore(a, true);
    expect(ok.status).toBe(204);
    expect(await live()).toEqual([expect.objectContaining({ id: a, filename: 'notes.md' })]);
    expect((await docs()).find((d) => d.id === b)).toMatchObject({ trashed: true });
    // Knowledge only grows: the live file's items stay and now belong to the restored file (CR-009 RULE-077).
    const items = await kbRows();
    expect(items).toContainEqual(
      expect.objectContaining({ body: 'New notes about receipts.', trashed: false }),
    );
    expect(items.every((i) => i.source_document_id === a && !i.trashed)).toBe(true);
  });

  it('ENH-005 restore without a conflict works as before; replace=true is harmless; attachments never conflict', async () => {
    const a = await upload('alone.md', files.text('alone'));
    await trash(a);
    expect((await restore(a, true)).status).toBe(204);
    expect(await live()).toEqual([expect.objectContaining({ id: a })]);
    // A chat attachment holds no name and never moves to or from the Trash alone (CR-009 RULE-075).
    const attached = await upload('alone.md', files.text('attachment'), { purpose: 'context' });
    const del = await call(trashDocument, apiRequest('DELETE', `/documents/${attached}`, { cookie }), {
      documentId: attached,
    });
    expect(del.status).toBe(409);
    expect((await live()).map((d) => d.id)).toEqual(expect.arrayContaining([a, attached]));
  });

  it('ENH-005 an upload and a restore of the same name at the same time: only one succeeds', async () => {
    const a = await upload('same-time.md', files.text('first'));
    await trash(a);
    const [restored, started] = await Promise.all([restore(a), start('SAME-TIME.md', files.text('second'))]);
    expect([restored.status, started.status].filter((s) => s === 409)).toHaveLength(1);
    expect(await live()).toHaveLength(1);
  });
});

/** About 1,500 characters of letters-only words unique to section `n`, so each is its own extracted chunk. */
function section(n: number): string {
  let seed = 7919 * (n + 1);
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const words: string[] = [];
  while (words.join(' ').length < 1_500) {
    let word = '';
    for (let i = 0; i < 6; i += 1) {
      seed = (seed * 48_271) % 2_147_483_647;
      word += letters[seed % 26];
    }
    words.push(word);
  }
  return words.join(' ');
}
