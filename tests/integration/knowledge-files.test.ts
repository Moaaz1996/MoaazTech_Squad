import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as getAccess, PUT as putAccess } from '@/app/api/v1/documents/[documentId]/access/route';
import { DELETE as trashDocument } from '@/app/api/v1/documents/[documentId]/route';
import { POST as completeUpload } from '@/app/api/v1/documents/[documentId]/complete/route';
import { GET as listDocuments } from '@/app/api/v1/documents/route';
import { POST as uploadUrl } from '@/app/api/v1/documents/upload-url/route';
import { PATCH as patchItem } from '@/app/api/v1/kb/items/[kbItemId]/route';
import { POST as fromDocument } from '@/app/api/v1/kb/items/from-document/route';
import { POST as restoreThread } from '@/app/api/v1/threads/[threadId]/restore/route';
import { DELETE as deleteThread } from '@/app/api/v1/threads/[threadId]/route';
import { POST as restoreItem } from '@/app/api/v1/trash/[itemType]/[itemId]/restore/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';

import * as files from '../support/files';
import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * CR-009 part 1 (US-058..US-061; FR-095, FR-096, FR-098; RULE-074..RULE-077; EC-065..EC-075; API-046, API-049,
 * API-050, API-054, API-056, API-107, API-110, API-111): knowledge files and chat attachments are two kinds of
 * file; a knowledge file becomes knowledge by itself and decides which agents may use its items; a chat
 * attachment lives and dies with its conversation. Real services and SQL on PGlite, in-memory object storage.
 */
let app: TestApp;
let cookie: string;
let threadId: string;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const MD = 'text/markdown';
const DAY = 24 * 60 * 60 * 1000;

interface Doc {
  id: string;
  filename: string;
  status: string;
  purpose: string;
  threadId: string | null;
  access?: { scope: string; agentIds: string[] };
  kbItemCount?: number;
}
interface StartBody {
  document: Doc;
  duplicate: boolean;
  upload: { uploadUrl: string } | null;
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
  await app.db.query(`delete from public.agent where not is_builtin`);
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
  threadId = await newThread('Contract review');
  cookie = await signInOwner(app); // earlier tests move the clock past the session's idle limit
});

async function newThread(title: string): Promise<string> {
  const id = randomUUID();
  await app.db.query(
    `insert into public.thread (id, account_id, title, last_message_at) values ($1, $2, $3, $4)`,
    [id, app.owner.accountId, title, app.clock.now()],
  );
  return id;
}

async function agentId(slug: string): Promise<string> {
  const [row] = await app.db.query<{ id: string }>(`select id from public.agent where slug = $1`, [slug]);
  return row!.id;
}

function start(filename: string, bytes: Uint8Array, extra: Record<string, unknown> = {}): Promise<Response> {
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
        purpose: 'knowledge',
        ...extra,
      },
    }),
  );
}

/** The browser flow: upload-url → PUT to storage → complete → processing (and adding to knowledge) finishes. */
async function upload(
  filename: string,
  bytes: Uint8Array,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const res = await start(filename, bytes, extra);
  expect([200, 201]).toContain(res.status);
  const body = (await res.json()) as StartBody;
  expect(contractErrors('UploadUrlResponse', body)).toEqual([]);
  if (body.upload) {
    app.store.upload(app.store.presigned.at(-1)!.key, bytes);
    const done = await call(
      completeUpload,
      apiRequest('POST', `/documents/${body.document.id}/complete`, { cookie }),
      { documentId: body.document.id },
    );
    expect(done.status).toBe(202);
    await app.settle();
  }
  return body.document.id;
}

const attach = (filename: string, bytes: Uint8Array, thread = threadId) =>
  upload(filename, bytes, { purpose: 'context', threadId: thread });

async function list(query = ''): Promise<Doc[]> {
  const res = await call(listDocuments, apiRequest('GET', `/documents?limit=50${query}`, { cookie }));
  expect(res.status).toBe(200);
  return ((await res.json()) as { items: Doc[] }).items;
}

const items = () =>
  app.db.query<{
    id: string;
    body: string;
    scope: string;
    source_document_id: string | null;
    trashed: boolean;
    agents: string[];
  }>(
    `select k.id, k.body, k.scope, k.source_document_id, k.trashed_at is not null as trashed,
       coalesce((select array_agg(ka.agent_id::text order by ka.agent_id::text) from public.kb_item_agent ka
                 where ka.kb_item_id = k.id), '{}') as agents
     from public.kb_item k order by k.body`,
  );

function setAccess(documentId: string, body: Record<string, unknown>): Promise<Response> {
  return call(
    putAccess,
    apiRequest('PUT', `/documents/${documentId}/access`, {
      cookie,
      body,
      headers: { 'idempotency-key': randomUUID() },
    }),
    { documentId },
  );
}

async function trashDoc(id: string): Promise<Response> {
  return call(trashDocument, apiRequest('DELETE', `/documents/${id}`, { cookie }), { documentId: id });
}

function restoreDoc(id: string): Promise<Response> {
  return call(restoreItem, apiRequest('POST', `/trash/document/${id}/restore`, { cookie }), {
    itemType: 'document',
    itemId: id,
  });
}

/** Sections of 1,500 letters-only characters, each its own chunk, unrelated to each other (RULE-020 finds nothing). */
function sections(count: number, salt: string): string {
  const out: string[] = [];
  for (let n = 0; n < count; n += 1) {
    let seed = 7919 * (n + 1) + salt.length * 104729;
    const words: string[] = [];
    while (words.join(' ').length < 1_500) {
      seed = (seed * 48271) % 2147483647;
      let word = '';
      for (let c = 0; c < 6; c += 1) {
        seed = (seed * 48271) % 2147483647;
        word += 'abcdefghijklmnopqrstuvwxyz'[seed % 26];
      }
      words.push(word);
    }
    out.push(words.join(' '));
  }
  return out.join('\n\n');
}

describe('US-058 FR-095 RULE-074 a knowledge file becomes knowledge by itself', () => {
  it('US-058 TC-214 the file is added to knowledge without another click; its items point at it', async () => {
    const id = await upload('pricing.md', files.text('Our standard discount for partners is ten percent.'));
    const rows = await items();
    expect(rows).toEqual([
      expect.objectContaining({ scope: 'shared', source_document_id: id, trashed: false }),
    ]);
    const [file] = await list();
    expect(file).toMatchObject({
      id,
      purpose: 'knowledge',
      threadId: null,
      access: { scope: 'shared' },
      kbItemCount: 1,
    });
    expect(contractErrors('Document', file)).toEqual([]);
  });

  it('US-059 TC-220 RULE-076 a file added for chosen agents gives items for those agents only', async () => {
    const hr = await agentId('hr');
    const id = await upload('HR policy.md', files.text('Annual leave is thirty working days.'), {
      access: { scope: 'agents', agentIds: [hr] },
    });
    expect(await items()).toEqual([
      expect.objectContaining({ scope: 'agents', agents: [hr], source_document_id: id }),
    ]);
    // An empty list and a deleted agent's id are refused before anything is stored.
    for (const access of [
      { scope: 'agents', agentIds: [] },
      { scope: 'agents' },
      { scope: 'agents', agentIds: [randomUUID()] },
    ]) {
      const res = await start('other.md', files.text(`other ${JSON.stringify(access)}`), { access });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('VALIDATION_FAILED');
    }
    expect(await list()).toHaveLength(1);
  });

  it('US-058 TC-232 EC-073 RULE-064 deleting a knowledge file keeps its knowledge; day 30 purges only the file', async () => {
    const id = await upload('pricing.md', files.text('Our standard discount for partners is ten percent.'));
    const keys = await app.db.query<{ storage_key: string; text_key: string | null }>(
      `select storage_key, text_key from public.document where id = $1`,
      [id],
    );
    expect((await trashDoc(id)).status).toBe(204);
    expect(await items()).toEqual([expect.objectContaining({ trashed: false, source_document_id: id })]);
    // Day 29: the file can come back.
    app.clock.advance(29 * DAY);
    cookie = await signInOwner(app);
    expect((await restoreDoc(id)).status).toBe(204);
    expect((await trashDoc(id)).status).toBe(204);
    // Day 30 after the second delete: file row and stored objects gone; items stay, no longer linked.
    app.clock.advance(30 * DAY + 1_000);
    await app.container.documents.purgeExpired(app.owner.accountId);
    expect(await app.db.query(`select 1 from public.document where id = $1`, [id])).toEqual([]);
    for (const key of [keys[0]!.storage_key, keys[0]!.text_key]) {
      if (key) expect(app.store.objects.has(key)).toBe(false);
    }
    expect(await items()).toEqual([expect.objectContaining({ trashed: false, source_document_id: null })]);
    cookie = await signInOwner(app);
  });
});

describe('US-061 FR-098 RULE-074 RULE-075 chat attachments', () => {
  it('US-061 TC-215 an attachment is never knowledge and is not listed with knowledge files', async () => {
    const id = await attach('contract.pdf.md', files.text('The supplier shall deliver monthly reports.'));
    expect(await items()).toEqual([]);
    expect(await list()).toEqual([]);
    const attachments = await list(`&purpose=context&threadId=${threadId}`);
    expect(attachments).toEqual([expect.objectContaining({ id, purpose: 'context', threadId })]);
    const res = await call(
      fromDocument,
      apiRequest('POST', '/kb/items/from-document', {
        cookie,
        body: { documentId: id },
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: 'CONFLICT', rule: 'RULE-074' });
    expect(await app.db.query(`select 1 from public.proposal`)).toEqual([]);
  });

  it('US-061 TC-215 RULE-074 an attachment needs a live conversation; "upload only" no longer exists', async () => {
    const bytes = files.text('Orphan attachment');
    const without = await start('orphan.md', bytes, { purpose: 'context' });
    expect(without.status).toBe(400);
    const gone = await start('orphan.md', bytes, { purpose: 'context', threadId: randomUUID() });
    expect(gone.status).toBe(400);
    const listed = await call(listDocuments, apiRequest('GET', '/documents?purpose=context', { cookie }));
    expect(listed.status).toBe(400);
  });

  it('US-061 TC-216 EC-065 an attachment may use a knowledge file name: no question, the file is untouched', async () => {
    const knowledge = await upload('BA_SKILL.md', files.text('Business analysts write user stories.'));
    const before = await items();
    const attached = await attach('ba_skill.md', files.text('A different file with the same name.'));
    expect(attached).not.toBe(knowledge);
    expect(await items()).toEqual(before);
    expect((await list()).map((d) => d.id)).toEqual([knowledge]);
  });

  it('US-061 TC-218 TC-219 EC-066 RULE-075 attachments go to and come back from the Trash only with their chat', async () => {
    const one = await attach('a.md', files.text('Attachment one'));
    const two = await attach('b.md', files.text('Attachment two'));
    // Alone: refused, nothing changes (OQ-16).
    const del = await trashDoc(one);
    expect(del.status).toBe(409);
    expect(await del.json()).toMatchObject({ code: 'CONFLICT', rule: 'RULE-075' });
    // With the chat: both go; the Trash lists the chat, not the files (OQ-17).
    const gone = await call(deleteThread, apiRequest('DELETE', `/threads/${threadId}`, { cookie }), {
      threadId,
    });
    expect(gone.status).toBe(204);
    const trashed = await app.db.query<{ id: string; trashed: boolean }>(
      `select id, trashed_at is not null as trashed from public.document order by id`,
    );
    expect(trashed.every((d) => d.trashed)).toBe(true);
    const trash = (await (await call(listTrash, apiRequest('GET', '/trash', { cookie }))).json()) as {
      items: { type: string; id: string }[];
    };
    expect(trash.items.map((i) => i.type)).toEqual(['thread']);
    // Restoring one alone is refused too.
    const alone = await restoreDoc(two);
    expect(alone.status).toBe(409);
    // Day 29: the chat comes back with both.
    app.clock.advance(29 * DAY);
    cookie = await signInOwner(app);
    const back = await call(restoreThread, apiRequest('POST', `/threads/${threadId}/restore`, { cookie }), {
      threadId,
    });
    expect(back.status).toBe(200);
    expect(
      (
        await app.db.query<{ trashed: boolean }>(
          `select trashed_at is not null as trashed from public.document`,
        )
      ).every((d) => !d.trashed),
    ).toBe(true);
    // Deleted again and left 30 days: the chat, its attachments and their stored files are purged.
    const keys = (
      await app.db.query<{ storage_key: string; text_key: string | null }>(
        `select storage_key, text_key from public.document`,
      )
    ).flatMap((k) => [k.storage_key, k.text_key].filter((x): x is string => x !== null));
    expect(keys.length).toBeGreaterThan(0);
    await call(deleteThread, apiRequest('DELETE', `/threads/${threadId}`, { cookie }), { threadId });
    app.clock.advance(30 * DAY + 1_000);
    await app.container.chat.purgeTrash(app.owner.accountId);
    expect(await app.db.query(`select 1 from public.document`)).toEqual([]);
    expect(keys.filter((k) => app.store.objects.has(k))).toEqual([]);
    cookie = await signInOwner(app);
  });

  it('US-061 TC-219 RULE-018 the retention purge removes a chat with its attachments and their files', async () => {
    await app.db.query(`update public.owner_settings set retention_days = 365`);
    await attach('old.md', files.text('Old attachment'));
    const [row] = await app.db.query<{ storage_key: string }>(`select storage_key from public.document`);
    app.clock.advance(366 * DAY);
    const result = await app.container.chat.applyRetention(app.owner.accountId);
    expect(result.purged).toBe(1);
    expect(await app.db.query(`select 1 from public.document`)).toEqual([]);
    expect(app.store.objects.has(row!.storage_key)).toBe(false);
    cookie = await signInOwner(app);
  });

  it('US-061 TC-217 EC-067 deleting the chat leaves an identical knowledge file and its items', async () => {
    const bytes = files.text('The policy text is identical in both places.');
    const knowledge = await upload('policy.md', bytes);
    const attached = await attach('policy.md', bytes);
    expect(attached).not.toBe(knowledge);
    const before = await items();
    await call(deleteThread, apiRequest('DELETE', `/threads/${threadId}`, { cookie }), { threadId });
    app.clock.advance(30 * DAY + 1_000);
    await app.container.chat.purgeTrash(app.owner.accountId);
    cookie = await signInOwner(app);
    expect((await list()).map((d) => d.id)).toEqual([knowledge]);
    expect(await items()).toEqual(before);
  });
});

describe('US-059 FR-096 RULE-076 which agents may use a knowledge file (API-110, API-111)', () => {
  it('US-059 TC-221 a change applies to every item from the file, in the Trash too, and to its pending suggestions', async () => {
    const [hr, legal] = [await agentId('hr'), await agentId('legal')];
    const id = await upload('HR policy.md', files.text(sections(3, 'hr')), {
      access: { scope: 'agents', agentIds: [hr] },
    });
    const rows = await items();
    expect(rows).toHaveLength(3);
    await app.db.query(`update public.kb_item set trashed_at = now() where id = $1`, [rows[0]!.id]);
    // A pending suggestion from the file (a duplicate found when it was added).
    await app.db.query(
      `insert into public.proposal (account_id, kind, origin, text, scope, agent_ids, source_ref, source_document_id,
         expires_at)
       values ($1, 'kb_item', 'upload', 'A suggestion from the file', 'agents', $2::uuid[], 'HR policy.md', $3,
         now() + interval '7 days')`,
      [app.owner.accountId, [hr], id],
    );

    const got = await call(getAccess, apiRequest('GET', `/documents/${id}/access`, { cookie }), {
      documentId: id,
    });
    expect(await got.json()).toEqual({ scope: 'agents', agentIds: [hr] });

    const res = await setAccess(id, { scope: 'agents', agentIds: [hr, legal] });
    expect(res.status).toBe(200);
    const result = await res.json();
    expect(contractErrors('KnowledgeAccessResult', result)).toEqual([]);
    expect(result).toMatchObject({ documentId: id, kbItemsUpdated: 3, proposalsUpdated: 1 });
    const both = [hr, legal].sort();
    expect((await items()).every((r) => r.scope === 'agents' && r.agents.join() === both.join())).toBe(true);
    const [proposal] = await app.db.query<{ scope: string; agent_ids: string[] }>(
      `select scope, agent_ids::text[] as agent_ids from public.proposal`,
    );
    expect([...proposal!.agent_ids].sort()).toEqual(both);

    expect((await setAccess(id, { scope: 'shared' })).status).toBe(200);
    expect((await items()).every((r) => r.scope === 'shared' && r.agents.length === 0)).toBe(true);
    expect(
      (await app.db.query<{ scope: string }>(`select scope from public.proposal`)).map((p) => p.scope),
    ).toEqual(['shared']);
  });

  it('US-059 TC-220 RULE-076 no agent, an unknown agent, or a chat attachment is refused', async () => {
    const id = await upload('file.md', files.text('Some knowledge.'));
    for (const body of [
      { scope: 'agents', agentIds: [] },
      { scope: 'agents' },
      { scope: 'agents', agentIds: [randomUUID()] },
    ]) {
      const res = await setAccess(id, body);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { code: string }).code).toBe('VALIDATION_FAILED');
    }
    const attached = await attach('chat.md', files.text('In a chat.'));
    expect((await setAccess(attached, { scope: 'shared' })).status).toBe(404);
    const got = await call(getAccess, apiRequest('GET', `/documents/${attached}/access`, { cookie }), {
      documentId: attached,
    });
    expect(got.status).toBe(404);
  });

  it('US-059 TC-222 an item from a file follows the file; an item not from a file keeps its own access', async () => {
    const hr = await agentId('hr');
    await upload('file.md', files.text('From the file.'));
    const [fileItem] = await items();
    const patch = (id: string, body: Record<string, unknown>) =>
      call(
        patchItem,
        apiRequest('PATCH', `/kb/items/${id}`, {
          cookie,
          body,
          headers: { 'idempotency-key': randomUUID() },
        }),
        { kbItemId: id },
      );
    const refused = await patch(fileItem!.id, { scope: 'agents', agentIds: [hr] });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: 'CONFLICT', rule: 'RULE-076' });
    // Other fields of a file item can still be edited.
    expect((await patch(fileItem!.id, { title: 'Renamed' })).status).toBe(200);
    const manual = await app.container.kb.create(app.owner.accountId, {
      body: 'Typed by the owner.',
      scope: 'shared',
    });
    expect((await patch(manual!.id, { scope: 'agents', agentIds: [hr] })).status).toBe(200);
    expect((await items()).find((r) => r.id === manual!.id)).toMatchObject({ scope: 'agents', agents: [hr] });
  });

  it('US-059 TC-223 EC-074 an access change while the file is being added applies to what is still to come', async () => {
    const [hr, legal] = [await agentId('hr'), await agentId('legal')];
    const kb = app.container.kb;
    const automatic = kb.fromDocument.bind(kb);
    kb.fromDocument = () => Promise.resolve({ jobId: randomUUID() }); // the automatic add has not started yet
    const id = await upload('large.md', files.text(sections(3, 'large')), {
      access: { scope: 'agents', agentIds: [hr] },
    });
    kb.fromDocument = automatic;
    // The first section, then the change, then the rest.
    const first = await app.container.kb.runFromDocument(
      app.owner.accountId,
      { documentId: id },
      { deadline: 0 },
    );
    expect(first.nextSection).toBe(1);
    expect((await setAccess(id, { scope: 'agents', agentIds: [legal] })).status).toBe(200);
    await app.container.kb.runFromDocument(app.owner.accountId, { documentId: id, fromSection: 1 });
    const rows = await items();
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.agents.join() === legal)).toBe(true);
  });

  it('US-059 TC-224 EC-075 D-9 the only agent of a file is deleted: transfer moves the file; Trash leaves "choose agents"', async () => {
    const finance = await agentId('finance');
    const sales = await app.container.agents.create(app.owner.accountId, {
      nameEn: 'Sales',
      nameAr: 'المبيعات',
      aliases: ['sales'],
      roleEn: 'Sales',
      roleAr: 'المبيعات',
      instructions: 'You help the sales team with prices and quotes.',
      enabled: true,
    });
    const id = await upload('Pricing.md', files.text('Partner price list for the sales team.'), {
      access: { scope: 'agents', agentIds: [sales.id] },
    });
    await app.container.agents.remove(app.owner.accountId, sales.id, { kbItems: { transferTo: finance } });
    expect(await app.container.documents.getAccess(app.owner.accountId, id)).toEqual({
      scope: 'agents',
      agentIds: [finance],
    });
    expect(await items()).toEqual([expect.objectContaining({ agents: [finance], trashed: false })]);

    const sales2 = await app.container.agents.create(app.owner.accountId, {
      nameEn: 'Sales Two',
      nameAr: 'المبيعات ٢',
      aliases: ['sales2'],
      roleEn: 'Sales',
      roleAr: 'المبيعات',
      instructions: 'You help the sales team with prices and quotes.',
      enabled: true,
    });
    const other = await upload('Quotes.md', files.text('Quotes are valid for thirty days.'), {
      access: { scope: 'agents', agentIds: [sales2.id] },
    });
    await app.container.agents.remove(app.owner.accountId, sales2.id, { kbItems: 'trash' });
    // The file never becomes shared by itself: it waits for the owner's choice and adds nothing.
    expect(await app.container.documents.getAccess(app.owner.accountId, other)).toEqual({
      scope: 'agents',
      agentIds: [],
    });
    expect((await items()).find((r) => r.source_document_id === other)).toMatchObject({ trashed: true });
    const again = await call(
      fromDocument,
      apiRequest('POST', '/kb/items/from-document', {
        cookie,
        body: { documentId: other },
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(again.status).toBe(409);
    // Choosing agents brings it back to normal.
    expect((await setAccess(other, { scope: 'agents', agentIds: [finance] })).status).toBe(200);
  });

  it('US-060 TC-226 D-4 RULE-077 a replacement keeps the old access and its items', async () => {
    const hr = await agentId('hr');
    const old = await upload('BA_SKILL.md', files.text(sections(2, 'v1')), {
      access: { scope: 'agents', agentIds: [hr] },
    });
    const v2 = files.text(`${sections(2, 'v1')}\n\n${sections(1, 'new part')}`);
    const fresh = await upload('BA_SKILL.md', v2, { replaceDocumentId: old });
    expect(await app.container.documents.getAccess(app.owner.accountId, fresh)).toEqual({
      scope: 'agents',
      agentIds: [hr],
    });
    const rows = await items();
    expect(rows).toHaveLength(3);
    expect(rows.every((r) => r.source_document_id === fresh && r.agents.join() === hr && !r.trashed)).toBe(
      true,
    );
  });
});
