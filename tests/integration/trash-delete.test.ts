import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { withAccountContext } from '@/lib/db/context';

import { DELETE as deleteForGood } from '@/app/api/v1/trash/[itemType]/[itemId]/route';
import { POST as deleteMany } from '@/app/api/v1/trash/delete/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';

import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedMember, seedOrganization } from './support/db';

/** CR-038 (US-177; FR-198; RULE-181, EC-365, EC-366): TC-584, "Delete for good" for one item of the Trash. */
let app: TestApp;
let team: string;
let sara: string; // owner of the team
let ali: string; // member
const cookies = new Map<string, string>();

const rows = <T extends object = { id: string }>(sql: string, args: unknown[] = []) =>
  app.db.query<T>(sql, args);
const one = async (sql: string, args: unknown[]) => (await rows(sql, args))[0]!.id;
const count = async (table: string, id: string) =>
  (await rows(`select id from public.${table} where id = $1`, [id])).length;
const req = (who: string, method: string, path: string, body?: unknown) =>
  apiRequest(method, path, { cookie: cookies.get(who), account: team, body });
const remove = async (who: string, type: string, id: string) =>
  call(deleteForGood, req(who, 'DELETE', `/trash/${type}/${id}`), { itemType: type, itemId: id });
const removeMany = async (who: string, items: { type: string; id: string }[]) =>
  call(deleteMany, req(who, 'POST', '/trash/delete', { items }));
const listed = async (who: string) =>
  (
    (await (await call(listTrash, req(who, 'GET', '/trash'))).json()) as { items: { id: string }[] }
  ).items.map((i) => i.id);

async function signIn(userId: string): Promise<string> {
  const token = randomUUID() + randomUUID();
  await rows(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [team, userId, sha256Hex(token), app.clock.now()],
  );
  cookies.set(userId, `${SESSION_COOKIE}=${token}`);
  return userId;
}

const document = async (owner: string, purpose: 'knowledge' | 'context', threadId: string | null) => {
  const id = randomUUID();
  await rows(
    `insert into public.document (id, account_id, owner_user_id, filename, mime_type, size_bytes, sha256, storage_key, text_key, status, purpose, thread_id)
     values ($1, $2, $3, $4, 'text/plain', 5, $5, $6, $7, 'ready', $8, $9)`,
    [
      id,
      team,
      owner,
      `${id}.txt`,
      sha256Hex(id),
      `docs/${team}/${id}`,
      `doc-text/${team}/${id}`,
      purpose,
      threadId,
    ],
  );
  for (const key of [`docs/${team}/${id}`, `doc-text/${team}/${id}`]) await app.store.put(key, 'text');
  return id;
};
const item = (owner: string, body: string, from: { thread?: string; document?: string } = {}) =>
  app.db.transaction(async (tx) => {
    await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
    const source = from.document ? 'upload' : 'manual';
    const [row] = await tx.query<{ id: string }>(
      `insert into public.kb_item (account_id, owner_user_id, body, scope, source_type, source_thread_id, source_document_id, content_hash)
       values ($1, $2, $3, 'shared', $4, $5, $6, $7) returning id`,
      [team, owner, body, source, from.thread ?? null, from.document ?? null, sha256Hex(body)],
    );
    return row!.id;
  });
const trash = (table: string, id: string) =>
  rows(`update public.${table} set trashed_at = $2 where id = $1`, [id, app.clock.now()]);

async function meeting(owner: string): Promise<{ id: string; keys: string[] }> {
  const id = await one(
    `insert into public.meeting (account_id, owner_user_id, title, source, status, consent_confirmed_at, transcript_key)
     values ($1, $2, 'Weekly', 'recorded', 'ready', now(), $3) returning id`,
    [team, owner, `meeting-text/${team}/x.txt`],
  );
  const keys = [`meeting-text/${team}/x.txt`, `meeting-audio/${team}/a`, `meeting-audio/${team}/v`];
  await rows(
    `insert into public.meeting_chunk (account_id, owner_user_id, meeting_id, seq, storage_key, size_bytes, video_key, video_bytes)
     values ($1, $2, $3, 0, $4, 1000, $5, 5000)`,
    [team, owner, id, keys[1], keys[2]],
  );
  for (const key of keys) await app.store.put(key, 'x');
  return { id, keys };
}

beforeAll(async () => {
  app = await createTestApp({ SESSION_IDLE_MINUTES: '200000', SESSION_MAX_HOURS: '200000' });
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await signIn(app.owner.userId);
  ali = await signIn(await seedMember(app.pg, team, 'ali@example.test'));
});
afterAll(async () => app.close());
beforeEach(async () => {
  app.store.reset();
  for (const table of ['meeting', 'kb_item', 'document', 'thread', 'note', 'task'])
    await rows(`delete from public.${table}`);
});

describe('US-177 TC-584 delete for good from the Trash (RULE-181)', () => {
  it('US-177 each kind is gone at once with its files, and knowledge taken from it stays', async () => {
    const thread = await one(
      `insert into public.thread (account_id, owner_user_id, title) values ($1, $2, 'Chat') returning id`,
      [team, sara],
    );
    const attachment = await document(sara, 'context', thread);
    const fromChat = await item(sara, 'Learned in the chat', { thread });
    const file = await document(sara, 'knowledge', null);
    const fromFile = await item(sara, 'Learned from the file', { document: file });
    const own = await item(sara, 'Not needed');
    const note = await one(
      `insert into public.note (account_id, owner_user_id, body) values ($1, $2, 'N') returning id`,
      [team, sara],
    );
    const task = await one(
      `insert into public.task (account_id, owner_user_id, title) values ($1, $2, 'T') returning id`,
      [team, sara],
    );
    const met = await meeting(sara);
    const all: [string, string][] = [
      ['thread', thread],
      ['document', file],
      ['kb_item', own],
      ['note', note],
      ['task', task],
      ['meeting', met.id],
    ];
    for (const [table, id] of all) await trash(table, id);
    await rows(`update public.document set trashed_at = $2 where id = $1`, [attachment, app.clock.now()]);
    expect(await listed(sara)).toHaveLength(6);
    for (const [type, id] of all) {
      const res = await remove(sara, type, id);
      expect(res.status, type).toBe(204);
      expect(await count(type, id), type).toBe(0);
    }
    expect(await count('document', attachment)).toBe(0);
    expect(app.store.objects.size).toBe(0);
    expect(await count('kb_item', fromChat)).toBe(1);
    expect(await count('kb_item', fromFile)).toBe(1);
    expect(await listed(sara)).toEqual([]);
  });

  it('EC-365 an item that is not in the Trash stays: restored elsewhere, already deleted, unknown kind', async () => {
    const met = await meeting(sara);
    expect((await remove(sara, 'meeting', met.id)).status).toBe(404);
    const file = await document(sara, 'knowledge', null);
    expect((await remove(sara, 'document', file)).status).toBe(404);
    expect((await remove(sara, 'note', randomUUID())).status).toBe(404);
    expect((await remove(sara, 'agent', met.id)).status).toBe(400);
    expect(await count('meeting', met.id)).toBe(1);
    expect(await count('document', file)).toBe(1);
    expect(app.store.objects.size).toBe(5);
  });

  it('US-177 a colleague deletes nothing of others; the owner of the team only knowledge that is shared (RULE-158)', async () => {
    const met = await meeting(sara);
    const file = await document(sara, 'knowledge', null);
    const secret = await item(ali, 'Private of Ali');
    const shared = await item(ali, 'Shared by Ali');
    await rows(`update public.kb_item set share_scope = 'account' where id = $1`, [shared]);
    for (const [table, id] of [
      ['meeting', met.id],
      ['document', file],
      ['kb_item', secret],
      ['kb_item', shared],
    ] as const)
      await trash(table, id);
    expect((await remove(ali, 'meeting', met.id)).status).toBe(404);
    expect((await remove(ali, 'document', file)).status).toBe(404);
    expect((await remove(sara, 'kb_item', secret)).status).toBe(404);
    expect((await remove(sara, 'kb_item', shared)).status).toBe(204);
    expect([
      await count('meeting', met.id),
      await count('document', file),
      await count('kb_item', secret),
    ]).toEqual([1, 1, 1]);
  });

  it('EC-366 when the file storage fails the item stays in the Trash, and the next try works', async () => {
    const met = await meeting(sara);
    const file = await document(sara, 'knowledge', null);
    await trash('meeting', met.id);
    await trash('document', file);
    const broken = vi.spyOn(app.store, 'delete').mockRejectedValue(new Error('STORAGE_DELETE_FAILED_500'));
    expect((await remove(sara, 'meeting', met.id)).status).toBe(503);
    expect((await remove(sara, 'document', file)).status).toBe(503);
    broken.mockRestore();
    expect(await listed(sara)).toEqual(expect.arrayContaining([met.id, file]));
    expect((await remove(sara, 'meeting', met.id)).status).toBe(204);
    expect((await remove(sara, 'document', file)).status).toBe(204);
    expect(app.store.objects.size).toBe(0);
  });

  it('DEF-059 a file that was uploaded but never reported goes too; the nightly step keeps what it could not delete', async () => {
    const met = await meeting(sara);
    await app.store.put(`meeting-audio/${team}/${met.id}/07-video.webm`, 'x');
    await rows(`update public.meeting set trashed_at = $2 where id = $1`, [
      met.id,
      new Date(app.clock.now().getTime() - 31 * 86_400_000),
    ]);
    const night = () =>
      withAccountContext({ accountId: team, userId: sara, actor: 'member' }, () =>
        app.container.meetings.purgeExpired(team),
      );
    const broken = vi.spyOn(app.store, 'list').mockRejectedValue(new Error('STORAGE_LIST_FAILED_500'));
    await night();
    broken.mockRestore();
    expect(await count('meeting', met.id)).toBe(1);
    await night();
    expect(await count('meeting', met.id)).toBe(0);
    expect(app.store.objects.size).toBe(0);
  });
});

describe('US-179 TC-586 delete several items of the Trash (API-276, RULE-183)', () => {
  const noteOf = (who: string) =>
    one(`insert into public.note (account_id, owner_user_id, body) values ($1, $2, 'N') returning id`, [
      team,
      who,
    ]);

  it('EC-370 EC-371 each on its own: one is restored elsewhere, one fails in the storage, a colleague’s stays', async () => {
    const [note, restored, foreign] = [await noteOf(sara), await noteOf(sara), await noteOf(ali)];
    const met = await meeting(sara);
    const file = await document(sara, 'knowledge', null);
    for (const [table, id] of [
      ['note', note],
      ['note', foreign],
      ['meeting', met.id],
      ['document', file],
    ] as const)
      await trash(table, id);
    const real = app.store.delete.bind(app.store);
    const broken = vi.spyOn(app.store, 'delete').mockImplementation(async (key) => {
      if (key.startsWith('docs/')) throw new Error('STORAGE_DELETE_FAILED_500');
      return real(key);
    });
    const res = await removeMany(sara, [
      { type: 'document', id: file },
      { type: 'note', id: note },
      { type: 'note', id: note },
      { type: 'note', id: restored },
      { type: 'note', id: foreign },
      { type: 'meeting', id: met.id },
    ]);
    broken.mockRestore();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      deleted: 2,
      results: [
        { type: 'document', id: file, status: 'failed' },
        { type: 'note', id: note, status: 'deleted' },
        { type: 'note', id: restored, status: 'not_found' },
        { type: 'note', id: foreign, status: 'not_found' },
        { type: 'meeting', id: met.id, status: 'deleted' },
      ],
    });
    expect([await count('note', restored), await count('note', foreign)]).toEqual([1, 1]);
    expect([await count('note', note), await count('meeting', met.id)]).toEqual([0, 0]);
    expect(await listed(sara)).toEqual([file]);
    expect((await removeMany(sara, [{ type: 'document', id: file }])).status).toBe(200);
    expect(await listed(sara)).toEqual([]);
    expect(app.store.objects.size).toBe(0);
  });

  it('US-179 no items, more than 50 and an unknown kind are refused', async () => {
    const many = Array.from({ length: 51 }, () => ({ type: 'note', id: randomUUID() }));
    for (const items of [[], many, [{ type: 'agent', id: randomUUID() }]])
      expect((await removeMany(sara, items)).status).toBe(400);
  });
});
