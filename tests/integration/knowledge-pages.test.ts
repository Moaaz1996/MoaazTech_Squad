import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { GET as listFiles } from '@/app/api/v1/documents/route';
import { GET as listItems } from '@/app/api/v1/kb/items/route';
import { GET as listProposals } from '@/app/api/v1/kb/proposals/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { SESSION_COOKIE } from '@/lib/cookies';
import { sha256Hex } from '@/lib/crypto/hash';

import { apiRequest, call, createTestApp, type TestApp } from './support/app';
import { seedMember, seedOrganization } from './support/db';

/** CR-045 (US-187, US-188; RULE-196..RULE-198, EC-394, EC-395; DEF-062): numbered pages and the Trash of the knowledge. */
let app: TestApp;
let team: string;
let sara: string;
let ali: string;
let file: string;
const cookies = new Map<string, string>();

interface PageOf {
  items: { id: string; type?: string; filename?: string; body?: string }[];
  paging?: { page: number; pages: number; total: number };
}

const rows = <T extends object = { id: string }>(sql: string, args: unknown[] = []) =>
  app.db.query<T>(sql, args);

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
const get = (handler: typeof listItems, who: string, path: string) =>
  call(handler, apiRequest('GET', path, { cookie: cookies.get(who), account: team }));
async function read(handler: typeof listItems, who: string, path: string): Promise<PageOf> {
  const res = await get(handler, who, path);
  expect(res.status, path).toBe(200);
  return (await res.json()) as PageOf;
}

beforeAll(async () => {
  app = await createTestApp();
  team = await seedOrganization(app.pg, app.owner.userId, 'Alpha Co', 'active');
  sara = await signIn(app.owner.userId);
  ali = await signIn(await seedMember(app.pg, team, 'ali@example.test'));
  const now = app.clock.now();
  const files = await rows(
    `insert into public.document (account_id, owner_user_id, filename, mime_type, size_bytes, sha256, storage_key, status, purpose, created_at, trashed_at)
     select $1, $2, 'File ' || g, 'text/plain', 5, md5(g::text) || md5(g::text), 'docs/' || g, 'ready', 'knowledge',
            $3::timestamptz - g * interval '1 minute', case when g > 120 then $3::timestamptz end
     from generate_series(1, 123) g returning id, filename`,
    [team, sara, now],
  );
  file = files[0]!.id;
  await app.db.transaction(async (tx) => {
    await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
    await tx.query(
      `insert into public.kb_item (account_id, owner_user_id, body, scope, source_type, source_document_id, content_hash, created_at, trashed_at)
       select $1, $2, 'Item ' || g, 'shared', case when g <= 3 then 'upload' else 'manual' end, case when g <= 3 then $4::uuid end,
              'h' || g, $3::timestamptz - g * interval '1 minute', case when g > 130 then $3::timestamptz end
       from generate_series(1, 132) g`,
      [team, sara, now, file],
    );
  });
  await rows(
    `insert into public.proposal (account_id, owner_user_id, kind, origin, text, scope, expires_at)
     select $1, $2, 'kb_item', 'correction', 'Suggestion ' || g, 'shared', now() + interval '300 days' from generate_series(1, 25) g`,
    [team, sara],
  );
  await rows(
    `insert into public.thread (account_id, owner_user_id, title, trashed_at) values ($1, $2, 'Chat', $3)`,
    [team, sara, now],
  );
});
afterAll(() => app.close());

describe('US-188 TC-600 DEF-062 every file, item and suggestion can be reached (RULE-198, EC-394)', () => {
  it.each([
    ['files', listFiles, '/documents', 120],
    ['items', listItems, '/kb/items', 130],
    ['suggestions', listProposals, '/kb/proposals', 25],
  ] as const)('%s: the pages hold each one exactly once', async (_name, handler, path, total) => {
    const pages = Math.ceil(total / 50);
    const seen = new Set<string>();
    for (let page = 1; page <= pages; page += 1) {
      const body = await read(handler, sara, `${path}?page=${page}&limit=50`);
      expect(body.paging).toEqual({ page, pages, total });
      for (const item of body.items) seen.add(item.id);
    }
    expect(seen.size).toBe(total);
    // EC-395: the last page that exists; more than 100 rows, or page and cursor together, are refused.
    expect((await read(handler, sara, `${path}?page=999&limit=50`)).paging!.page).toBe(pages);
    expect((await get(handler, sara, `${path}?page=1&limit=1000`)).status).toBe(400);
    expect((await get(handler, sara, `${path}?page=1&cursor=abc`)).status).toBe(400);
    // RULE-158: a colleague has none of them.
    expect((await read(handler, ali, `${path}?page=1`)).paging).toEqual({ page: 1, pages: 1, total: 0 });
  });
});

describe('US-187 TC-598 TC-599 the knowledge of one file, and its Trash', () => {
  it('only the items taken from the file, also with a search', async () => {
    const of = await read(listItems, sara, `/kb/items?page=1&documentId=${file}`);
    expect(of.items.map((i) => i.body)).toEqual(['Item 1', 'Item 2', 'Item 3']);
    expect(of.paging!.total).toBe(3);
    expect((await read(listItems, sara, `/kb/items?page=1&documentId=${file}&q=2`)).paging!.total).toBe(1);
    expect((await get(listItems, sara, '/kb/items?documentId=x')).status).toBe(400);
  });

  it('RULE-196 the tab Trash has the files and the items, and nothing else', async () => {
    const knowledge = await read(listTrash, sara, '/trash?type=knowledge&page=1');
    expect(knowledge.paging!.total).toBe(5);
    expect(new Set(knowledge.items.map((i) => i.type))).toEqual(new Set(['document', 'kb_item']));
    expect((await read(listTrash, sara, '/trash?page=1')).paging!.total).toBe(6);
  });
});
