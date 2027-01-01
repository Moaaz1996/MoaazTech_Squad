import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GET as listThreads, POST as createThread } from '@/app/api/v1/threads/route';
import { DELETE as trashThread, PATCH as patchThread } from '@/app/api/v1/threads/[threadId]/route';
import { POST as restoreThread } from '@/app/api/v1/threads/[threadId]/restore/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { POST as restoreSeveral } from '@/app/api/v1/trash/restore/route';
import { setContainerForTests } from '@/app/_server/container';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * CR-012 build PR 2: pinned conversations (US-069, FR-108, RULE-080; API-034, API-037) and restoring several
 * Trash items (US-068, FR-107, RULE-082; API-115). Undo (US-067) uses the existing endpoints and is covered by
 * the e2e tests. Real services and SQL on PGlite.
 */

let app: TestApp;
let cookie: string;

interface ThreadBody {
  id: string;
  title: string;
  status: string;
  pinned: boolean;
  pinnedAt?: string | null;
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
  await app.db.query(`delete from public.thread`);
  await app.db.query(`delete from public.note`);
  await app.db.query(`delete from public.document`);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
});

async function newThread(title: string, minutesAgo = 0): Promise<string> {
  const res = await call(
    createThread,
    apiRequest('POST', '/threads', { cookie, body: { title }, headers: { 'idempotency-key': randomUUID() } }),
  );
  expect(res.status).toBe(201);
  const { id } = (await res.json()) as { id: string };
  await app.db.query(`update public.thread set last_message_at = $2 where id = $1`, [
    id,
    new Date(app.clock.now().getTime() - minutesAgo * 60_000),
  ]);
  return id;
}

function patch(id: string, body: Record<string, unknown>, locale = 'en'): Promise<Response> {
  return call(
    patchThread,
    apiRequest('PATCH', `/threads/${id}`, { cookie, body, headers: { 'accept-language': locale } }),
    { threadId: id },
  );
}

async function list(query = ''): Promise<{ items: ThreadBody[]; nextCursor: string | null }> {
  const res = await call(listThreads, apiRequest('GET', `/threads${query}`, { cookie }));
  expect(res.status).toBe(200);
  const page = (await res.json()) as { items: ThreadBody[]; nextCursor: string | null };
  expect(contractErrorsForArray('Thread', page.items)).toEqual([]);
  return page;
}

async function titles(query = ''): Promise<string[]> {
  return (await list(query)).items.map((t) => t.title);
}

async function trash(id: string): Promise<void> {
  const res = await call(trashThread, apiRequest('DELETE', `/threads/${id}`, { cookie }), { threadId: id });
  expect(res.status).toBe(204);
}

describe('US-069 pin conversations (API-034, API-037; RULE-080)', () => {
  it('US-069 TC-267 FR-108 pinned first, most recently pinned on top, then by last activity; search keeps its order', async () => {
    const a = await newThread('A plan', 30);
    const b = await newThread('B plan', 20);
    const c = await newThread('C plan', 10);
    await newThread('D other', 40);
    expect(await titles()).toEqual(['C plan', 'B plan', 'A plan', 'D other']);

    let res = await patch(a, { pinned: true });
    expect(res.status).toBe(200);
    const pinnedA = (await res.json()) as ThreadBody;
    expect(contractErrors('Thread', pinnedA)).toEqual([]);
    expect(pinnedA.pinned).toBe(true);
    expect(pinnedA.pinnedAt).toEqual(expect.any(String));
    // Pin B a moment later; a new message arrives in C.
    await app.db.query(`update public.thread set pinned_at = pinned_at - interval '1 minute' where id = $1`, [
      a,
    ]);
    res = await patch(b, { pinned: true });
    expect(res.status).toBe(200);
    await app.db.query(`update public.thread set last_message_at = $2 where id = $1`, [c, app.clock.now()]);
    expect(await titles()).toEqual(['B plan', 'A plan', 'C plan', 'D other']);

    // Pinning an already pinned thread keeps its pin time (and the order).
    const before = (await list()).items.find((t) => t.id === a)?.pinnedAt;
    await patch(a, { pinned: true });
    expect((await list()).items.find((t) => t.id === a)?.pinnedAt).toBe(before);
    expect(await titles()).toEqual(['B plan', 'A plan', 'C plan', 'D other']);

    // Search results keep their order (by last activity) and carry the pin.
    const search = await list(`?q=${encodeURIComponent('plan')}`);
    expect(search.items.map((t) => t.title)).toEqual(['C plan', 'B plan', 'A plan']);
    expect(search.items.filter((t) => t.pinned).map((t) => t.title)).toEqual(['B plan', 'A plan']);

    // Unpin A: back to its place by last activity, pinnedAt cleared.
    res = await patch(a, { pinned: false });
    expect(((await res.json()) as ThreadBody).pinnedAt).toBeNull();
    expect(await titles()).toEqual(['B plan', 'C plan', 'A plan', 'D other']);
  });

  it('US-069 TC-267 the cursor continues the unpinned part only (pinned threads are on the first page)', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 5; i += 1) ids.push(await newThread(`T${i}`, i));
    await patch(ids[4]!, { pinned: true }); // the oldest one
    const p1 = await list('?limit=2');
    expect(p1.items.map((t) => t.title)).toEqual(['T4', 'T0', 'T1']);
    const p2 = await list(`?limit=2&cursor=${p1.nextCursor}`);
    expect(p2.items.map((t) => t.title)).toEqual(['T2', 'T3']);
    expect(p2.nextCursor).toBeNull();
  });

  it('US-069 TC-268 EC-084 ten pins are allowed; the 11th is 422 PIN_LIMIT_REACHED and nothing changes', async () => {
    const ids: string[] = [];
    for (let i = 0; i < 11; i += 1) ids.push(await newThread(`P${i}`, i));
    for (const id of ids.slice(0, 10)) expect((await patch(id, { pinned: true })).status).toBe(200);
    const refused = await patch(ids[10]!, { pinned: true });
    expect(refused.status).toBe(422);
    const problem = (await refused.json()) as { code: string; title: string; rule: string };
    expect(contractErrors('Problem', problem)).toEqual([]);
    expect(problem).toMatchObject({
      code: 'PIN_LIMIT_REACHED',
      rule: 'RULE-080',
      title: 'You can pin up to 10 conversations. Unpin one first.',
    });
    const arabic = await patch(ids[10]!, { pinned: true }, 'ar');
    expect(((await arabic.json()) as { title: string }).title).toBe(
      'يمكنك تثبيت 10 محادثات على الأكثر. ألغِ تثبيت إحداها أولًا.',
    );
    const [count] = await app.db.query<{ n: number }>(
      `select count(*)::int as n from public.thread where pinned and trashed_at is null`,
    );
    expect(count!.n).toBe(10);
    const [eleventh] = await app.db.query<{ pinned: boolean; title: string }>(
      `select pinned, title from public.thread where id = $1`,
      [ids[10]],
    );
    expect(eleventh).toEqual({ pinned: false, title: 'P10' });
    // A rename together with a refused pin changes nothing either.
    expect((await patch(ids[10]!, { pinned: true, title: 'Renamed' })).status).toBe(422);
    expect(await titles()).toContain('P10');
    // Unpin one, then the 11th can be pinned.
    expect((await patch(ids[0]!, { pinned: false })).status).toBe(200);
    expect((await patch(ids[10]!, { pinned: true })).status).toBe(200);
  });

  it('US-069 TC-269 RULE-018 a pinned chat is kept by the keep-period; archive keeps the pin; Trash removes it', async () => {
    const kept = await newThread('Kept', 60 * 24 * 400);
    const old = await newThread('Old', 60 * 24 * 400);
    const second = await newThread('Second', 5);
    await patch(kept, { pinned: true });
    await app.container.chat.applyRetention(app.owner.accountId);
    const left = await app.db.query<{ id: string }>(
      `select id from public.thread where id = any($1::uuid[])`,
      [[kept, old]],
    );
    expect(left.map((r) => r.id)).toEqual([kept]);

    await patch(second, { pinned: true });
    const archived = await patch(second, { status: 'archived' });
    expect(await archived.json()).toMatchObject({ status: 'archived', pinned: true });
    const archivedList = await list('?status=archived');
    expect(archivedList.items.map((t) => [t.title, t.pinned])).toEqual([['Second', true]]);

    await trash(second);
    const [row] = await app.db.query<{ pinned: boolean; pinned_at: Date | null }>(
      `select pinned, pinned_at from public.thread where id = $1`,
      [second],
    );
    expect(row).toEqual({ pinned: false, pinned_at: null });
    const back = await call(restoreThread, apiRequest('POST', `/threads/${second}/restore`, { cookie }), {
      threadId: second,
    });
    expect(back.status).toBe(200);
    expect(await back.json()).toMatchObject({ pinned: false, pinnedAt: null, status: 'archived' });
  });

  it('US-069 a thread in the Trash cannot be pinned (404)', async () => {
    const id = await newThread('Gone');
    await trash(id);
    expect((await patch(id, { pinned: true })).status).toBe(404);
  });
});

// --- API-115 ---------------------------------------------------------------------------------------------

async function note(body: string, trashedDaysAgo: number | null = 0): Promise<string> {
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.note (account_id, body, trashed_at) values ($1, $2, $3) returning id`,
    [
      app.owner.accountId,
      body,
      trashedDaysAgo === null ? null : new Date(app.clock.now().getTime() - trashedDaysAgo * 86_400_000),
    ],
  );
  return row!.id;
}

async function document(
  filename: string,
  options: { trashed?: boolean; threadId?: string } = {},
): Promise<string> {
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.document (account_id, sha256, filename, mime_type, size_bytes, storage_key, status, purpose,
       thread_id, trashed_at)
     values ($1, $2, $3, 'text/markdown', 4, $4, 'ready', $5, $6, $7) returning id`,
    [
      app.owner.accountId,
      randomUUID().replaceAll('-', '').padEnd(64, '0'),
      filename,
      `documents/${randomUUID()}`,
      options.threadId ? 'context' : 'knowledge',
      options.threadId ?? null,
      options.trashed ? app.clock.now() : null,
    ],
  );
  return row!.id;
}

interface BulkResult {
  restored: number;
  results: {
    type: string;
    id: string;
    status: string;
    existingDocument?: { id: string; name: string } | null;
  }[];
}

async function restoreMany(
  items: unknown,
  options: { csrf?: boolean } = {},
): Promise<{ status: number; body: BulkResult & { code?: string } }> {
  const res = await call(
    restoreSeveral,
    apiRequest('POST', '/trash/restore', { cookie, body: { items }, csrf: options.csrf }),
  );
  const body = (await res.json()) as BulkResult & { code?: string };
  if (res.status === 200) expect(contractErrors('BulkRestoreResult', body)).toEqual([]);
  else expect(contractErrors('Problem', body)).toEqual([]);
  return { status: res.status, body };
}

describe('US-068 restore several Trash items (API-115; RULE-082)', () => {
  it('US-068 TC-264 FR-107 three notes and two conversations (one with an attachment) come back in one call', async () => {
    const notes = [await note('One'), await note('Two'), await note('Three')];
    const plain = await newThread('Plain');
    const withFile = await newThread('With file');
    const attachment = await document('brief.md', { threadId: withFile });
    await trash(plain);
    await trash(withFile);
    const trashPage = await call(listTrash, apiRequest('GET', '/trash?limit=50', { cookie }));
    const items = ((await trashPage.json()) as { items: { type: string; id: string }[] }).items;
    expect(items).toHaveLength(5);

    const { status, body } = await restoreMany(items.map(({ type, id }) => ({ type, id })));
    expect(status).toBe(200);
    expect(body.restored).toBe(5);
    expect(body.results.map((r) => r.status)).toEqual(Array(5).fill('restored'));
    expect(body.results.map((r) => r.id)).toEqual(items.map((i) => i.id)); // request order
    const [file] = await app.db.query<{ trashed_at: Date | null }>(
      `select trashed_at from public.document where id = $1`,
      [attachment],
    );
    expect(file!.trashed_at).toBeNull(); // RULE-075: with its conversation
    const live = await app.db.query(
      `select 1 from public.task where id = any($1::uuid[]) and trashed_at is null`, // RULE-192
      [notes],
    );
    expect(live).toHaveLength(3);
    const after = await call(listTrash, apiRequest('GET', '/trash', { cookie }));
    expect(((await after.json()) as { items: unknown[] }).items).toEqual([]);

    // Sending the same list again restores nothing more.
    const again = await restoreMany(items.map(({ type, id }) => ({ type, id })));
    expect(again.body.restored).toBe(0);
    expect(again.body.results.map((r) => r.status)).toEqual(Array(5).fill('not_found'));
  });

  it('US-068 TC-265 EC-085 each item is reported with its reason; the others are restored', async () => {
    const ok = await note('Restorable');
    const expired = await note('Expired', 31);
    const elsewhere = await note('Restored on another device', null);
    const file = await document('BA_SKILL.md', { trashed: true });
    const holder = await document('ba_skill.md');
    const thread = await newThread('Has attachment');
    const attachment = await document('inside.md', { threadId: thread });
    await trash(thread);

    const { status, body } = await restoreMany([
      { type: 'note', id: ok },
      { type: 'document', id: file },
      { type: 'note', id: elsewhere },
      { type: 'note', id: expired },
      { type: 'document', id: attachment },
      { type: 'meeting', id: randomUUID() },
    ]);
    expect(status).toBe(200);
    expect(body.restored).toBe(1);
    expect(body.results).toEqual([
      { type: 'note', id: ok, status: 'restored' },
      {
        type: 'document',
        id: file,
        status: 'name_exists',
        existingDocument: { id: holder, name: 'ba_skill.md' },
      },
      { type: 'note', id: elsewhere, status: 'not_found' },
      { type: 'note', id: expired, status: 'gone' },
      { type: 'document', id: attachment, status: 'conflict' },
      { type: 'meeting', id: expect.any(String), status: 'not_found' },
    ]);
    // The file stays in the Trash and the live one keeps its name (never replaced here, RULE-077).
    const docs = await app.db.query<{ id: string; trashed: boolean }>(
      `select id, trashed_at is not null as trashed from public.document where id = any($1::uuid[]) order by filename`,
      [[file, holder]],
    );
    expect(docs).toEqual(
      expect.arrayContaining([
        { id: file, trashed: true },
        { id: holder, trashed: false },
      ]),
    );
  });

  it('US-068 TC-266 limits: 50 accepted, 51 and 0 refused, a repeated item counts once', async () => {
    const id = await note('Once');
    const fifty = [
      { type: 'note', id },
      ...Array.from({ length: 49 }, () => ({ type: 'task', id: randomUUID() })),
    ];
    const accepted = await restoreMany(fifty);
    expect(accepted.status).toBe(200);
    expect(accepted.body.results).toHaveLength(50);
    expect(accepted.body.restored).toBe(1);

    const fiftyOne = [...fifty, { type: 'task', id: randomUUID() }];
    expect((await restoreMany(fiftyOne)).status).toBe(400);
    expect((await restoreMany([])).status).toBe(400);
    expect((await restoreMany([{ type: 'agent', id: randomUUID() }])).body.code).toBe('VALIDATION_FAILED');
    expect((await restoreMany([{ type: 'note', id: 'not-a-uuid' }])).status).toBe(400);

    const twice = await note('Twice');
    const dup = await restoreMany([
      { type: 'note', id: twice },
      { type: 'note', id: twice },
    ]);
    expect(dup.body.results).toEqual([{ type: 'note', id: twice, status: 'restored' }]);
    expect(dup.body.restored).toBe(1);
  });

  it('US-068 API-115 needs the CSRF header and a session', async () => {
    const id = await note('Guarded');
    expect((await restoreMany([{ type: 'note', id }], { csrf: false })).status).toBe(403);
    const anonymous = await call(
      restoreSeveral,
      apiRequest('POST', '/trash/restore', { body: { items: [{ type: 'note', id }] } }),
    );
    expect(anonymous.status).toBe(401);
    const [row] = await app.db.query<{ trashed: boolean }>(
      `select trashed_at is not null as trashed from public.note where id = $1`,
      [id],
    );
    expect(row!.trashed).toBe(true);
  });

  it('US-068 RULE-080 a restored conversation comes back unpinned (the Trash removed the pin)', async () => {
    const id = await newThread('Pinned once');
    await patch(id, { pinned: true });
    await trash(id);
    const { body } = await restoreMany([{ type: 'thread', id }]);
    expect(body.results[0]!.status).toBe('restored');
    expect((await list()).items).toEqual([expect.objectContaining({ id, pinned: false, pinnedAt: null })]);
  });
});
