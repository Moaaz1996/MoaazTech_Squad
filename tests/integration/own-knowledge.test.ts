import { createHash, randomUUID } from 'node:crypto';

import { strFromU8, unzipSync } from 'fflate';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PUT as putAvailability } from '@/app/api/v1/account/agents/[agentId]/availability/route';
import { DELETE as removeMember } from '@/app/api/v1/account/members/[userId]/route';
import { PUT as fileAccess } from '@/app/api/v1/documents/[documentId]/access/route';
import { POST as completeUpload } from '@/app/api/v1/documents/[documentId]/complete/route';
import { DELETE as deleteFile } from '@/app/api/v1/documents/[documentId]/route';
import { PUT as shareFile } from '@/app/api/v1/documents/[documentId]/sharing/route';
import { GET as listFiles } from '@/app/api/v1/documents/route';
import { POST as uploadUrl } from '@/app/api/v1/documents/upload-url/route';
import {
  DELETE as deleteItem,
  GET as getItem,
  PATCH as patchItem,
} from '@/app/api/v1/kb/items/[kbItemId]/route';
import { PUT as shareItem } from '@/app/api/v1/kb/items/[kbItemId]/sharing/route';
import { GET as listItems, POST as createItem } from '@/app/api/v1/kb/items/route';
import { POST as answerLost } from '@/app/api/v1/kb/unavailable-agents/route';
import { POST as restoreOne } from '@/app/api/v1/trash/[itemType]/[itemId]/restore/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';
import { withAccountContext } from '@/lib/db/context';
import { purgeCategories, sweepPlan } from '@/modules/privacy/account-data';
import { buildExport } from '@/modules/privacy/export';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { asMember, seedMember, seedOrganization } from './support/db';
import { connectAi } from './support/slice7';

/** CR-026 (US-155; FR-174, RULE-158, RULE-126): TC-538 and TC-539, own knowledge that is shared by hand. */

interface Person {
  userId: string;
  cookie: string;
}
interface Sharing {
  scope: 'private' | 'members' | 'account';
  memberIds?: string[];
}
interface Known {
  id: string;
  body?: string;
  filename?: string;
  createdByMe: boolean;
  createdBy: string | null;
  canEdit: boolean;
  canDelete: boolean;
  sharing: Sharing | null;
}

let app: TestApp;
let team: string;
let sara: Person; // team owner
let mona: Person; // admin
let ali: Person;
let omar: Person;
let finance: string;
let hr: string;

const json = async <T>(res: Response, status = 200): Promise<T> => {
  const body = (await res.json()) as T;
  expect(res.status, JSON.stringify(body)).toBe(status);
  return body;
};
const code = async (res: Response) =>
  res.status === 204 ? '204' : `${res.status} ${((await res.json()) as { code?: string }).code ?? ''}`.trim();

async function sessionOf(userId: string): Promise<Person> {
  const token = randomUUID() + randomUUID();
  await app.db.query(
    `insert into ops.user_session (account_id, user_id, token_hash, last_activity_at, created_at)
     values ($1, $2, $3, $4, $4)`,
    [team, userId, sha256Hex(token), app.clock.now()],
  );
  return { userId, cookie: `${SESSION_COOKIE}=${token}` };
}
const request = (who: Person, method: string, url: string, body?: unknown) =>
  apiRequest(method, url, {
    cookie: who.cookie,
    account: team,
    body,
    headers: { 'idempotency-key': randomUUID() },
  });
const as = <T>(who: Person, fn: () => Promise<T>) =>
  withAccountContext({ accountId: team, userId: who.userId, actor: 'member' }, fn);

const add = async (who: Person, body: string, agentIds?: string[]) =>
  json<Known>(
    await call(
      createItem,
      request(
        who,
        'POST',
        '/kb/items',
        agentIds ? { body, scope: 'agents', agentIds } : { body, scope: 'shared' },
      ),
    ),
    201,
  );
const share = (who: Person, id: string, sharing: Sharing) =>
  call(shareItem, request(who, 'PUT', `/kb/items/${id}/sharing`, sharing), { kbItemId: id });
const with_ = (...people: Person[]): Sharing => ({
  scope: 'members',
  memberIds: people.map((p) => p.userId),
});
const items = async (who: Person, q = '') =>
  (await json<{ items: Known[] }>(await call(listItems, request(who, 'GET', `/kb/items?limit=100${q}`))))
    .items;
const sees = async (who: Person, id: string) => (await items(who)).some((i) => i.id === id);
/** What this person's agent would answer from. */
const uses = async (who: Person, agentId: string, question: string) =>
  (await as(who, () => app.container.retrieval.searchKb(team, agentId, question))).map((k) => k.body);
const open = (who: Person, id: string) =>
  call(getItem, request(who, 'GET', `/kb/items/${id}`), { kbItemId: id });

const uploadSlot = (who: Person, filename: string, text: string, extra: object = {}) =>
  call(
    uploadUrl,
    request(who, 'POST', '/documents/upload-url', {
      filename,
      mimeType: 'text/plain',
      sizeBytes: Buffer.byteLength(text),
      sha256: createHash('sha256').update(text).digest('hex'),
      purpose: 'knowledge',
      ...extra,
    }),
  );
async function upload(who: Person, filename: string, text: string, extra: object = {}): Promise<string> {
  const res = await uploadSlot(who, filename, text, extra);
  const body = (await res.json()) as { document: { id: string }; upload: unknown };
  expect(res.status, JSON.stringify(body)).toBeLessThan(202);
  if (body.upload) {
    app.store.upload(app.store.presigned.at(-1)!.key, Buffer.from(text));
    const done = await call(completeUpload, request(who, 'POST', `/documents/${body.document.id}/complete`), {
      documentId: body.document.id,
    });
    expect(done.status).toBe(202);
    await app.settle();
  }
  return body.document.id;
}
const shareDoc = (who: Person, id: string, sharing: Sharing) =>
  call(shareFile, request(who, 'PUT', `/documents/${id}/sharing`, sharing), { documentId: id });
const docs = async (who: Person) =>
  (await json<{ items: Known[] }>(await call(listFiles, request(who, 'GET', '/documents?limit=100')))).items;
const trashIds = async (who: Person) =>
  (
    await json<{ items: { id: string }[] }>(await call(listTrash, request(who, 'GET', '/trash?limit=100')))
  ).items.map((i) => i.id);
const restore = (who: Person, itemType: string, itemId: string) =>
  call(restoreOne, request(who, 'POST', `/trash/${itemType}/${itemId}/restore`), { itemType, itemId });
const giveFinance = (...people: Person[]) =>
  call(
    putAvailability,
    request(
      sara,
      'PUT',
      `/account/agents/${finance}/availability`,
      people.length ? { mode: 'chosen', memberIds: people.map((p) => p.userId) } : { mode: 'all' },
    ),
    { agentId: finance },
  );

beforeAll(async () => {
  app = await createTestApp();
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await sessionOf(app.owner.userId);
  mona = await sessionOf(await seedMember(app.pg, team, 'mona@example.test', 'admin'));
  ali = await sessionOf(await seedMember(app.pg, team, 'ali@example.test'));
  omar = await sessionOf(await seedMember(app.pg, team, 'omar@example.test'));
  await app.db.query(`update public.app_user set display_name = 'Ali' where id = $1`, [ali.userId]);
  await connectAi(app, team);
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 2)`,
    [team],
  );
  const agents = await app.db.query<{ id: string; slug: string }>(
    `select id, slug from public.agent where account_id = $1`,
    [team],
  );
  finance = agents.find((a) => a.slug === 'finance')!.id;
  hr = agents.find((a) => a.slug === 'hr')!.id;
}, 120_000);
afterAll(async () => app.close());
beforeEach(async () => {
  await app.db.query('delete from ops.rate_limit_bucket');
  await app.db.query('delete from public.kb_item');
  await app.db.query('delete from public.document');
  await app.db.query(`delete from public.agent_member`);
  await app.db.query(`update public.agent set availability = 'all' where account_id = $1`, [team]);
  app.models.reset();
});

describe('TC-538 knowledge is private until it is shared (US-155, RULE-158)', () => {
  it('step 1: nobody finds a trace of new knowledge, also not the owner and not by direct request', async () => {
    const item = await add(ali, 'Marker zebra price is 5 SAR', [finance]);
    expect(contractErrors('KbItem', item)).toEqual([]);
    expect(item).toMatchObject({
      createdByMe: true,
      createdBy: null,
      canEdit: true,
      canDelete: true,
      sharing: { scope: 'private', memberIds: [] },
    });
    // The owner's and the admins' own knowledge is private first, too.
    const saras = await add(sara, 'Marker giraffe price is 9 SAR');
    expect(saras.sharing?.scope).toBe('private');
    expect(await sees(mona, saras.id)).toBe(false);

    for (const who of [sara, mona, omar]) {
      expect(await sees(who, item.id)).toBe(false);
      expect(await items(who, '&q=zebra')).toEqual([]);
      expect(await uses(who, finance, 'zebra')).toEqual([]);
      expect(await code(await open(who, item.id))).toBe('404 NOT_FOUND');
      expect(await code(await share(who, item.id, { scope: 'account' }))).toBe('404 NOT_FOUND');
      const change = request(who, 'PATCH', `/kb/items/${item.id}`, { body: 'x' });
      expect(await code(await call(patchItem, change, { kbItemId: item.id }))).toBe('404 NOT_FOUND');
      const gone = request(who, 'DELETE', `/kb/items/${item.id}`);
      expect(await code(await call(deleteItem, gone, { kbItemId: item.id }))).toBe('404 NOT_FOUND');
      const files = await as(who, () =>
        buildExport(app.container.db, app.store, team, { createdAt: app.clock.now(), timeZone: 'UTC' }),
      );
      const content = Object.values(unzipSync(files.zip)).map((f) => strFromU8(f));
      expect(content.some((f) => f.includes('zebra'))).toBe(false);
      expect(files.counts.kb_item).toBe(who === sara ? 1 : 0);
    }
    expect(await uses(ali, finance, 'zebra')).toHaveLength(1);
    // The agent table does not tell others about it either.
    const rows = await asMember(app.pg, { accountId: team, userId: sara.userId }, (tx) =>
      tx.query(`select 1 from public.kb_item_agent where kb_item_id = '${item.id}'`),
    );
    expect(rows.rows).toEqual([]);
  });

  it('steps 2, 3 and 5: only Omar, then everybody; nobody else changes it; Ali and the admin stop it (EC-314)', async () => {
    const { id } = await add(ali, 'Marker zebra price is 5 SAR', [finance]);
    const saved = await json(await share(ali, id, with_(omar, omar, ali)));
    expect(contractErrors('SharingScope', saved)).toEqual([]);
    expect(saved).toEqual({ scope: 'members', memberIds: [omar.userId] });
    expect(await uses(omar, finance, 'zebra')).toHaveLength(1);
    expect(await uses(omar, hr, 'zebra')).toEqual([]);
    // Owner and admins see that it is shared, so that they can stop it; their agents do not use it.
    expect(await sees(sara, id)).toBe(true);
    expect(await uses(sara, finance, 'zebra')).toEqual([]);

    await json(await share(ali, id, { scope: 'account' }));
    for (const who of [sara, mona, omar]) expect(await uses(who, finance, 'zebra')).toHaveLength(1);
    const omars = (await items(omar)).find((i) => i.id === id);
    expect(omars).toMatchObject({
      createdByMe: false,
      createdBy: 'Ali',
      canEdit: false,
      canDelete: false,
      sharing: { scope: 'account', memberIds: [] },
    });
    for (const who of [omar, mona, sara]) {
      const change = request(who, 'PATCH', `/kb/items/${id}`, { body: 'x' });
      expect(await code(await call(patchItem, change, { kbItemId: id }))).toBe('403 FORBIDDEN');
      // The database refuses it as well.
      const direct = asMember(app.pg, { accountId: team, userId: who.userId }, (tx) =>
        tx.query<{ id: string }>(`update public.kb_item set body = 'x' where id = '${id}' returning id`),
      );
      if (who === omar) expect((await direct).rows).toEqual([]);
      else await expect(direct).rejects.toThrow('FORBIDDEN');
    }
    const remove = request(omar, 'DELETE', `/kb/items/${id}`);
    expect(await code(await call(deleteItem, remove, { kbItemId: id }))).toBe('403 FORBIDDEN');
    expect(await code(await share(omar, id, { scope: 'private' }))).toBe('403 FORBIDDEN');

    // An admin narrows, but never widens again.
    await json(await share(mona, id, with_(omar)));
    expect(await code(await share(mona, id, { scope: 'account' }))).toBe('403 FORBIDDEN');
    expect(await code(await share(mona, id, with_(omar, sara)))).toBe('403 FORBIDDEN');
    expect(await json(await share(mona, id, { scope: 'private' }))).toEqual({
      scope: 'private',
      memberIds: [],
    });
    expect(await uses(omar, finance, 'zebra')).toEqual([]);
    expect(await code(await open(omar, id))).toBe('404 NOT_FOUND');
    expect(await code(await open(mona, id))).toBe('404 NOT_FOUND');
    await json(await share(ali, id, { scope: 'account' }));
    await json(await share(ali, id, { scope: 'private' }));
    expect(await uses(omar, finance, 'zebra')).toEqual([]);
    expect(await uses(ali, finance, 'zebra')).toHaveLength(1);
  });

  it('step 4 (EC-313): shared for an agent the other member cannot use; it works once the agent is given', async () => {
    await json(await giveFinance(ali));
    const { id } = await add(ali, 'Marker zebra price is 5 SAR', [finance]);
    await json(await share(ali, id, { scope: 'account' }));
    expect(await sees(omar, id)).toBe(false);
    expect(await code(await open(omar, id))).toBe('404 NOT_FOUND');
    expect(await uses(omar, finance, 'zebra')).toEqual([]);
    await json(await giveFinance(ali, omar));
    expect(await uses(omar, finance, 'zebra')).toHaveLength(1);
  });

  it('API-163 refuses unknown people and wrong bodies; a personal account has nobody to share with', async () => {
    const { id } = await add(ali, 'Marker zebra');
    const bad: unknown[] = [
      { scope: 'members' },
      { scope: 'members', memberIds: [] },
      { scope: 'members', memberIds: [ali.userId] }, // only himself
      { scope: 'members', memberIds: [randomUUID()] },
      { scope: 'account', memberIds: [omar.userId] },
      { scope: 'everybody' },
    ];
    for (const body of bad)
      expect(await code(await share(ali, id, body as Sharing)), JSON.stringify(body)).toBe(
        '400 VALIDATION_FAILED',
      );

    const own = { accountId: app.owner.accountId, userId: sara.userId, actor: 'member' as const };
    await withAccountContext(own, async () => {
      const mine = await app.container.kb.create(own.accountId, { body: 'Home rent', scope: 'shared' });
      expect(mine).toMatchObject({ createdByMe: true, sharing: null });
      await expect(
        app.container.kb.setSharing(own.accountId, mine!.id, { scope: 'private' }),
      ).rejects.toThrow('FORBIDDEN');
      expect(await app.container.kb.teamPeople()).toEqual([]);
    });
  });

  it('RULE-020 a check compares only with the own items and quotes nobody else', async () => {
    const { id } = await add(ali, 'Travel limit is 500 SAR per day');
    await json(await share(ali, id, { scope: 'account' }));
    await add(omar, 'Travel limit is 700 SAR per day'); // no question about Ali's item
    const again = await call(
      createItem,
      request(ali, 'POST', '/kb/items', { body: 'Travel limit is 700 SAR per day', scope: 'shared' }),
    );
    const problem = (await again.json()) as { code: string; candidates: { kbItemId: string }[] };
    expect(problem).toMatchObject({ code: 'KB_DUPLICATE_OR_CONFLICT', candidates: [{ kbItemId: id }] });
    // Replacing keeps the people; somebody else's item cannot be replaced.
    const replace = (who: Person) =>
      call(
        createItem,
        request(who, 'POST', '/kb/items', {
          body: 'Travel limit is 900 SAR per day',
          scope: 'shared',
          resolution: { action: 'replace', replaceItemId: id },
        }),
      );
    expect(await code(await replace(mona))).toBe('400 VALIDATION_FAILED');
    expect(await json<Known>(await replace(ali), 201)).toMatchObject({ sharing: { scope: 'account' } });
  });

  it('API-164 a file and everything taken from it is shared together; stopped by the owner of the team', async () => {
    const id = await upload(ali, 'budget.txt', 'Marker zebra budget is one million.');
    expect(await docs(sara)).toEqual([]);
    const [item] = await items(ali);
    expect(item).toMatchObject({ sharing: { scope: 'private' } });
    expect(await code(await share(ali, item!.id, { scope: 'account' }))).toBe('409 CONFLICT');
    expect(await code(await shareDoc(omar, id, { scope: 'account' }))).toBe('404 NOT_FOUND');

    await json(await shareDoc(ali, id, with_(omar)));
    expect(await uses(omar, finance, 'zebra budget')).toHaveLength(1);
    expect((await docs(omar))[0]).toMatchObject({ createdBy: 'Ali', canEdit: false, canDelete: false });
    expect(contractErrors('Document', (await docs(omar))[0])).toEqual([]);
    const access = (who: Person) =>
      call(fileAccess, request(who, 'PUT', `/documents/${id}/access`, { scope: 'agents', agentIds: [hr] }), {
        documentId: id,
      });
    expect(await code(await access(omar))).toBe('403 FORBIDDEN');
    expect(await code(await access(sara))).toBe('403 FORBIDDEN');
    const remove = (who: Person) =>
      call(deleteFile, request(who, 'DELETE', `/documents/${id}`), { documentId: id });
    expect(await code(await remove(omar))).toBe('403 FORBIDDEN');

    // A new version keeps the people; its knowledge stays shared with them.
    const text = 'Marker zebra budget is two million, approved in March.';
    const next = await upload(ali, 'budget.txt', text, { replaceDocumentId: id });
    expect(next).not.toBe(id);
    expect((await docs(omar)).map((d) => d.id)).toEqual([next]);
    await json(await shareDoc(sara, next, { scope: 'private' }));
    expect(await docs(omar)).toEqual([]);
    expect(await uses(omar, finance, 'zebra budget')).toEqual([]);
    expect((await uses(ali, finance, 'zebra budget')).length).toBeGreaterThan(0);
  });

  it('RULE-126 EC-224 the same name and the same file for two people; one name for the whole team', async () => {
    const text = 'Marker zebra policy: thirty days of leave.';
    const alis = await upload(ali, 'policy.txt', text);
    const omars = await upload(omar, 'Policy.txt', text);
    expect(omars).not.toBe(alis);
    await json(await shareDoc(ali, alis, { scope: 'account' }));
    expect(await code(await shareDoc(omar, omars, { scope: 'account' }))).toBe('409 DOCUMENT_NAME_EXISTS');
    await json(await shareDoc(omar, omars, with_(sara)));

    // Ali deletes his; Omar's takes the name; Ali's comes back for him only.
    const remove = request(ali, 'DELETE', `/documents/${alis}`);
    expect(await code(await call(deleteFile, remove, { documentId: alis }))).toBe('204');
    await json(await shareDoc(omar, omars, { scope: 'account' }));
    expect(await trashIds(sara)).toContain(alis);
    expect(await trashIds(omar)).not.toContain(alis);
    expect(await code(await restore(omar, 'document', alis))).toBe('404 NOT_FOUND');
    expect(await code(await restore(ali, 'document', alis))).toBe('204');
    expect((await docs(ali)).find((d) => d.id === alis)).toMatchObject({ sharing: { scope: 'private' } });
    expect((await docs(sara)).map((d) => d.id)).toEqual([omars]);
    // Added again after it was deleted: private, whatever it was.
    await call(deleteFile, request(omar, 'DELETE', `/documents/${omars}`), { documentId: omars });
    expect(await upload(omar, 'Policy.txt', text)).toBe(omars);
    expect((await docs(omar)).find((d) => d.id === omars)).toMatchObject({ sharing: { scope: 'private' } });
  });

  it('an admin deletes and restores what is shared; a private item of another person never shows in the Trash', async () => {
    const a = await add(ali, 'Marker zebra');
    const b = await add(ali, 'Marker giraffe');
    await json(await share(ali, a.id, { scope: 'account' }));
    const del = (who: Person, id: string) =>
      call(deleteItem, request(who, 'DELETE', `/kb/items/${id}`), { kbItemId: id });
    expect(await code(await del(mona, a.id))).toBe('204');
    expect(await code(await del(ali, b.id))).toBe('204');
    expect(await trashIds(mona)).toEqual([a.id]);
    expect((await trashIds(ali)).sort()).toEqual([a.id, b.id].sort());
    expect(await trashIds(omar)).toEqual([]);
    expect(await code(await restore(mona, 'kb_item', b.id))).toBe('404 NOT_FOUND');
    expect(await code(await restore(mona, 'kb_item', a.id))).toBe('204');
    expect(await sees(omar, a.id)).toBe(true);
  });

  it('RULE-110 a member who leaves is taken off the lists; owner and admins look after what that member shared', async () => {
    const eva = await sessionOf(await seedMember(app.pg, team, `eva-${randomUUID()}@example.test`));
    const evas = await add(eva, 'Marker zebra tax is 15 percent');
    const secret = await add(eva, 'Marker giraffe secret');
    await json(await share(eva, evas.id, { scope: 'account' }));
    const alis = await add(ali, 'Marker lion rent');
    await json(await share(ali, alis.id, with_(eva, omar)));
    const left = await call(removeMember, request(sara, 'DELETE', `/account/members/${eva.userId}`), {
      userId: eva.userId,
    });
    expect(left.status).toBe(204);
    expect((await items(ali)).find((i) => i.id === alis.id)?.sharing?.memberIds).toEqual([omar.userId]);
    expect((await items(mona)).find((i) => i.id === evas.id)).toMatchObject({
      createdBy: null,
      canEdit: true,
      canDelete: true,
    });
    expect((await items(omar)).find((i) => i.id === evas.id)).toMatchObject({ canEdit: false });
    const change = request(mona, 'PATCH', `/kb/items/${evas.id}`, { body: 'Marker zebra tax is 16 percent' });
    await json(await call(patchItem, change, { kbItemId: evas.id }));
    expect(await sees(sara, secret.id)).toBe(false);
  });

  it('DEF-041 "Delete everything" of the owner leaves the private files of the others', async () => {
    const alis = await upload(ali, 'mine.txt', 'Marker zebra diary.');
    const saras = await upload(sara, 'own.txt', 'Marker giraffe diary.');
    const { itemPrefixes } = await as(sara, () =>
      app.container.db.transaction((tx) =>
        purgeCategories(tx, team, ['chats', 'knowledge', 'meetings', 'exports'], app.clock.now()),
      ),
    );
    expect(itemPrefixes.sort()).toEqual([`doc-text/${team}/${saras}`, `documents/${team}/${saras}`]);
    expect(sweepPlan(team, ['chats', 'knowledge'], itemPrefixes, true).whole).toEqual([]);
    expect((await docs(ali)).map((d) => d.id)).toEqual([alis]);
    expect(await docs(sara)).toEqual([]);
  });

  it('SEC the database: no direct change of who sees something, no row in the name of another person', async () => {
    const { id } = await add(ali, 'Marker zebra');
    const direct = (who: Person, sql: string) =>
      asMember(app.pg, { accountId: team, userId: who.userId }, (tx) => tx.query(sql));
    await expect(
      direct(ali, `update public.kb_item set share_scope = 'account' where id = '${id}'`),
    ).rejects.toThrow('FORBIDDEN');
    await expect(
      direct(
        ali,
        `insert into public.kb_item_member (account_id, kb_item_id, user_id) values ('${team}', '${id}', '${omar.userId}')`,
      ),
    ).rejects.toThrow(/permission denied/);
    await expect(
      direct(
        omar,
        `with x as (select set_config('msq.kb_owner_action', 'on', true))
         insert into public.kb_item (account_id, owner_user_id, body, scope, source_type, content_hash)
         select '${team}', '${ali.userId}', 'as Ali', 'shared', 'manual', 'h' from x`,
      ),
    ).rejects.toThrow(/row-level security/);
  });
});

describe('TC-539 knowledge of a removed agent (EC-312)', () => {
  const lost = (who: Person) => as(who, () => app.container.kb.lostKnowledge());
  const answer = async (who: Person, action: 'keep' | 'delete') =>
    call(answerLost, request(who, 'POST', '/kb/unavailable-agents', { action, agentIds: [finance] }));

  it('nothing is deleted, each person is asked once and decides alone; it works again when the agent is back', async () => {
    const a = await add(ali, 'Marker zebra fee', [finance]);
    const both = await add(ali, 'Marker lion fee', [finance, hr]);
    const o = await add(omar, 'Marker zebra fee', [finance]);
    const file = await upload(omar, 'fees.txt', 'Marker giraffe fee.', {
      access: { scope: 'agents', agentIds: [finance] },
    });
    expect(await lost(ali)).toBeNull();
    await json(await giveFinance(sara));
    expect(await lost(ali)).toEqual({ agentIds: [finance], items: 1, files: 0 });
    expect(await lost(omar)).toEqual({ agentIds: [finance], items: 1, files: 1 });
    expect(await lost(sara)).toBeNull();
    const agents = await as(ali, () => app.container.kb.agents());
    expect(agents.find((x) => x.id === finance)).toMatchObject({ available: false });

    expect(await code(await answer(ali, 'keep'))).toBe('204');
    expect(await code(await answer(omar, 'delete'))).toBe('204');
    expect(await lost(ali)).toBeNull();
    expect(await lost(omar)).toBeNull();
    expect((await items(ali)).map((i) => i.id).sort()).toEqual([a.id, both.id].sort());
    expect(await items(omar)).toEqual([]);
    expect(await docs(omar)).toEqual([]);
    expect(await trashIds(omar)).toEqual(expect.arrayContaining([o.id, file]));

    await json(await giveFinance());
    expect(await uses(ali, finance, 'zebra')).toEqual(['Marker zebra fee']);
    expect(await uses(omar, finance, 'zebra')).toEqual([]);
  });

  it('the same when the agent is swapped out of the plan (chosen_at)', async () => {
    const a = await add(ali, 'Marker zebra fee', [finance]);
    const [row] = await app.db.query<{ chosen_at: Date }>(
      `select chosen_at from public.agent where id = $1`,
      [finance],
    );
    await app.db.query(`update public.agent set chosen_at = null, enabled = false where id = $1`, [finance]);
    expect(await lost(ali)).toMatchObject({ agentIds: [finance], items: 1 });
    await app.db.query(`update public.agent set chosen_at = $2, enabled = true where id = $1`, [
      finance,
      row!.chosen_at,
    ]);
    expect(await lost(ali)).toBeNull();
    expect(await sees(ali, a.id)).toBe(true);
  });
});
