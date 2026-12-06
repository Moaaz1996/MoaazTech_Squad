import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { PUT as rateMessage } from '@/app/api/v1/messages/[messageId]/rating/route';
import { POST as fromDocument } from '@/app/api/v1/kb/items/from-document/route';
import {
  DELETE as trashItem,
  GET as getItem,
  PATCH as patchItem,
} from '@/app/api/v1/kb/items/[kbItemId]/route';
import { GET as listItems, POST as createItem } from '@/app/api/v1/kb/items/route';
import { POST as bulkDecision } from '@/app/api/v1/kb/proposals/bulk-decision/route';
import { POST as decide } from '@/app/api/v1/kb/proposals/[proposalId]/decision/route';
import { GET as listProposals } from '@/app/api/v1/kb/proposals/route';
import { GET as listThreads } from '@/app/api/v1/threads/route';
import { POST as restoreItem } from '@/app/api/v1/trash/[itemType]/[itemId]/restore/route';
import { GET as listTrash } from '@/app/api/v1/trash/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';
import type { KbDeps } from '@/modules/kb';

import { contractErrors, contractErrorsForArray } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * Slice 4 Knowledge Base, proposals and training: US-022, US-024, US-025, US-046, US-048 (API-045,
 * API-051..059, API-106/107 for KB items). Real services and SQL on PGlite, fake AI models.
 */
let app: TestApp;
let cookie: string;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);

interface Item {
  id: string;
  title: string | null;
  body: string;
  scope: string;
  agentIds: string[];
  sourceType: string;
  validUntil: string | null;
  stale: boolean;
}
interface Proposal {
  id: string;
  kind: string;
  text: string;
  scope: string;
  agentIds: string[];
  flag: string;
  relatedKbItemId: string | null;
  status: string;
  origin: string;
  targetAgentId: string | null;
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
  await app.db.query(`delete from public.proposal`);
  await app.db.query(`delete from public.kb_item`);
  await app.db.query(`delete from public.thread`);
  await app.db.query(`delete from public.notification`);
  await app.db.query(`delete from public.document`);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
  await app.db.query(`delete from public.ai_connection`);
  await app.db.query(`delete from secure.secret`);
});

async function agentId(slug: string): Promise<string> {
  const [row] = await app.db.query<{ id: string }>(`select id from public.agent where slug = $1`, [slug]);
  return row!.id;
}

async function addConnection(): Promise<void> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-primary-a9F2');
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, 'chat', 'primary', 'openai', 'a9F2', $2, 'active', now()) returning id`,
    [app.owner.accountId, secretId],
  );
  await app.db.query(
    `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at) values ($1, $2, $3::jsonb, now())
     on conflict (connection_id) do nothing`,
    [
      row!.id,
      app.owner.accountId,
      { items: [{ id: 'fast-model-1', name: 'f', contextWindow: null, supportsTools: null }] },
    ],
  );
}

async function create(body: Record<string, unknown>): Promise<Response> {
  return call(
    createItem,
    apiRequest('POST', '/kb/items', { cookie, body, headers: { 'idempotency-key': randomUUID() } }),
  );
}

async function created(body: Record<string, unknown>): Promise<Item> {
  const res = await create(body);
  expect(res.status).toBe(201);
  const item = (await res.json()) as Item;
  expect(contractErrors('KbItem', item)).toEqual([]);
  return item;
}

async function items(query = ''): Promise<Item[]> {
  const res = await call(listItems, apiRequest('GET', `/kb/items?limit=100${query}`, { cookie }));
  expect(res.status).toBe(200);
  const body = (await res.json()) as { items: Item[] };
  expect(contractErrorsForArray('KbItem', body.items)).toEqual([]);
  return body.items;
}

async function proposals(status = 'pending'): Promise<Proposal[]> {
  const res = await call(listProposals, apiRequest('GET', `/kb/proposals?status=${status}`, { cookie }));
  expect(res.status).toBe(200);
  const body = (await res.json()) as { items: Proposal[] };
  expect(contractErrorsForArray('Proposal', body.items)).toEqual([]);
  return body.items;
}

async function decision(id: string, body: Record<string, unknown>): Promise<Response> {
  return call(decide, apiRequest('POST', `/kb/proposals/${id}/decision`, { cookie, body }), {
    proposalId: id,
  });
}

/** An agent reply in a thread, for ratings. */
async function agentMessage(slug = 'finance'): Promise<{ threadId: string; messageId: string }> {
  const [thread] = await app.db.query<{ id: string }>(
    `insert into public.thread (account_id, title) values ($1, 'Rated') returning id`,
    [app.owner.accountId],
  );
  const [message] = await app.db.query<{ id: string }>(
    `insert into public.message (account_id, thread_id, author_type, agent_id, content, status)
     values ($1, $2, 'agent', $3, 'VAT in KSA is 5%.', 'complete') returning id`,
    [app.owner.accountId, thread!.id, await agentId(slug)],
  );
  return { threadId: thread!.id, messageId: message!.id };
}

async function rate(messageId: string, body: Record<string, unknown>): Promise<Response> {
  return call(rateMessage, apiRequest('PUT', `/messages/${messageId}/rating`, { cookie, body }), {
    messageId,
  });
}

describe('US-022 manage the Knowledge Base (API-051..055)', () => {
  it('US-022 TC-070 RULE-017 an item scoped to Finance is visible to Finance only', async () => {
    const finance = await agentId('finance');
    const item = await created({
      body: 'Budget cap is 40,000 SAR',
      scope: 'agents',
      agentIds: [finance],
      title: 'Budget',
    });
    expect(item).toMatchObject({ scope: 'agents', agentIds: [finance], sourceType: 'manual', stale: false });
    expect((await items(`&agentId=${finance}`)).map((i) => i.id)).toEqual([item.id]);
    expect(await items(`&agentId=${await agentId('legal')}`)).toEqual([]);
    expect((await items('&scope=agents')).map((i) => i.id)).toEqual([item.id]);
    expect(await items('&scope=shared')).toEqual([]);
    const { retrieval } = app.container;
    const found = await retrieval.searchKb(app.owner.accountId, finance, 'what is the budget cap?');
    expect(found.map((r) => r.id)).toEqual([item.id]);
    expect(
      await retrieval.searchKb(app.owner.accountId, await agentId('legal'), 'what is the budget cap?'),
    ).toEqual([]);
  });

  it('US-022 RULE-017 scope "agents" needs at least one known agent', async () => {
    const res = await create({ body: 'x', scope: 'agents', agentIds: [] });
    expect(res.status).toBe(400);
    const unknown = await create({ body: 'x', scope: 'agents', agentIds: [randomUUID()] });
    expect(unknown.status).toBe(400);
  });

  it('US-022 search finds items by words in Arabic and English; get, edit and validity', async () => {
    const vat = await created({ body: 'VAT in KSA is 15%', scope: 'shared', title: 'VAT' });
    const ar = await created({ body: 'إجازة الموظف ثلاثون يوماً', scope: 'shared' });
    expect((await items('&q=vat')).map((i) => i.id)).toEqual([vat.id]);
    expect((await items(`&q=${encodeURIComponent('إجازة')}`)).map((i) => i.id)).toEqual([ar.id]);
    const got = await call(getItem, apiRequest('GET', `/kb/items/${vat.id}`, { cookie }), {
      kbItemId: vat.id,
    });
    expect(((await got.json()) as Item).body).toBe('VAT in KSA is 15%');
    const hr = await agentId('hr');
    const patched = await call(
      patchItem,
      apiRequest('PATCH', `/kb/items/${vat.id}`, {
        cookie,
        body: { scope: 'agents', agentIds: [hr], validUntil: '2026-11-20', title: '' },
      }),
      { kbItemId: vat.id },
    );
    expect(patched.status).toBe(200);
    const item = (await patched.json()) as Item;
    expect(item).toMatchObject({
      scope: 'agents',
      agentIds: [hr],
      validUntil: '2026-11-20',
      stale: true,
      title: null,
    });
    expect((await items('&stale=true')).map((i) => i.id)).toEqual([vat.id]);
    expect((await items('&stale=false')).map((i) => i.id)).toEqual([ar.id]);
    const back = await call(
      patchItem,
      apiRequest('PATCH', `/kb/items/${vat.id}`, {
        cookie,
        body: { scope: 'shared', validUntil: null, body: 'VAT is 15%' },
      }),
      { kbItemId: vat.id },
    );
    expect(await back.json()).toMatchObject({
      scope: 'shared',
      agentIds: [],
      validUntil: null,
      stale: false,
      body: 'VAT is 15%',
    });
    const empty = await call(patchItem, apiRequest('PATCH', `/kb/items/${vat.id}`, { cookie, body: {} }), {
      kbItemId: vat.id,
    });
    expect(empty.status).toBe(400);
  });

  it('US-022 lists newest first with a cursor', async () => {
    for (const body of ['Rent is due monthly', 'Zakat filing opens in May', 'Board meets quarterly']) {
      await created({ body, scope: 'shared' });
    }
    const first = (await (
      await call(listItems, apiRequest('GET', '/kb/items?limit=2', { cookie }))
    ).json()) as {
      items: Item[];
      nextCursor: string;
    };
    expect(first.items).toHaveLength(2);
    const second = (await (
      await call(listItems, apiRequest('GET', `/kb/items?limit=2&cursor=${first.nextCursor}`, { cookie }))
    ).json()) as { items: Item[]; nextCursor: string | null };
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    const bad = await call(listItems, apiRequest('GET', '/kb/items?cursor=nope', { cookie }));
    expect(bad.status).toBe(400);
  });

  it('US-022 TC-073 RULE-064 a deleted item is not used, stays in the Trash 30 days and can be restored', async () => {
    const item = await created({ body: 'Office opens at 8', scope: 'shared' });
    const del = await call(trashItem, apiRequest('DELETE', `/kb/items/${item.id}`, { cookie }), {
      kbItemId: item.id,
    });
    expect(del.status).toBe(204);
    expect(await items()).toEqual([]);
    const legal = await agentId('legal');
    expect(await app.container.retrieval.searchKb(app.owner.accountId, legal, 'office opens')).toEqual([]);
    const gone = await call(getItem, apiRequest('GET', `/kb/items/${item.id}`, { cookie }), {
      kbItemId: item.id,
    });
    expect(gone.status).toBe(404);
    const trash = (await (await call(listTrash, apiRequest('GET', '/trash', { cookie }))).json()) as {
      items: { type: string; id: string; title: string; purgeAt: string; trashedAt: string }[];
    };
    const entry = trash.items.find((t) => t.id === item.id)!;
    expect(entry).toMatchObject({ type: 'kb_item', title: 'Office opens at 8' });
    expect(Date.parse(entry.purgeAt) - Date.parse(entry.trashedAt)).toBe(30 * 24 * 3600 * 1000);
    expect(contractErrors('TrashItem', entry)).toEqual([]);
    const restore = await call(
      restoreItem,
      apiRequest('POST', `/trash/kb_item/${item.id}/restore`, { cookie }),
      {
        itemType: 'kb_item',
        itemId: item.id,
      },
    );
    expect(restore.status).toBe(204);
    expect((await items()).map((i) => i.id)).toEqual([item.id]);
    const again = await call(
      restoreItem,
      apiRequest('POST', `/trash/kb_item/${item.id}/restore`, { cookie }),
      {
        itemType: 'kb_item',
        itemId: item.id,
      },
    );
    expect(again.status).toBe(404);

    await call(trashItem, apiRequest('DELETE', `/kb/items/${item.id}`, { cookie }), { kbItemId: item.id });
    await app.db.query(
      `update public.kb_item set trashed_at = $2::timestamptz - interval '31 days' where id = $1`,
      [item.id, app.clock.now()],
    );
    const late = await call(
      restoreItem,
      apiRequest('POST', `/trash/kb_item/${item.id}/restore`, { cookie }),
      {
        itemType: 'kb_item',
        itemId: item.id,
      },
    );
    expect(late.status).toBe(410);
    const [left] = await app.db.query<{ n: number }>(`select count(*)::int as n from public.kb_item`);
    expect(left!.n).toBe(0);
  });

  it('US-012 API-106 the Trash pages across item types, newest first', async () => {
    const a = await created({ body: 'First trashed fact', scope: 'shared' });
    const b = await created({ body: 'Second trashed note', scope: 'shared' });
    await call(trashItem, apiRequest('DELETE', `/kb/items/${a.id}`, { cookie }), { kbItemId: a.id });
    app.clock.advance(1_000);
    await call(trashItem, apiRequest('DELETE', `/kb/items/${b.id}`, { cookie }), { kbItemId: b.id });
    const page1 = (await (await call(listTrash, apiRequest('GET', '/trash?limit=1', { cookie }))).json()) as {
      items: { id: string }[];
      nextCursor: string;
    };
    expect(page1.items.map((i) => i.id)).toEqual([b.id]);
    const page2 = (await (
      await call(listTrash, apiRequest('GET', `/trash?limit=1&cursor=${page1.nextCursor}`, { cookie }))
    ).json()) as { items: { id: string }[]; nextCursor: string | null };
    expect(page2).toEqual({ items: [expect.objectContaining({ id: a.id })], nextCursor: null });
    expect((await call(listTrash, apiRequest('GET', '/trash?cursor=bad', { cookie }))).status).toBe(400);
  });

  it('US-022 TC-192 DEV-20 an item whose only agent was deleted comes back shared when restored (API-107)', async () => {
    const [custom] = await app.db.query<{ id: string }>(
      `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar) values ($1, 'temp-kb', 'Temp', 'مؤقت', 'r', 'ر') returning id`,
      [app.owner.accountId],
    );
    const item = await created({ body: 'Private to temp', scope: 'agents', agentIds: [custom!.id] });
    await call(trashItem, apiRequest('DELETE', `/kb/items/${item.id}`, { cookie }), { kbItemId: item.id });
    await app.db.query(`delete from public.agent where id = $1`, [custom!.id]);
    await call(restoreItem, apiRequest('POST', `/trash/kb_item/${item.id}/restore`, { cookie }), {
      itemType: 'kb_item',
      itemId: item.id,
    });
    expect((await items()).find((i) => i.id === item.id)).toMatchObject({ scope: 'shared', agentIds: [] });
  });

  it('US-022 TC-071 RULE-016 nothing can insert a KB item without an owner action', async () => {
    await expect(
      app.db.query(
        `insert into public.kb_item (account_id, body, scope, source_type, content_hash) values ($1, 'x', 'shared', 'manual', 'h')`,
        [app.owner.accountId],
      ),
    ).rejects.toThrow(/KB_WRITE_REQUIRES_OWNER_ACTION/);
  });
});

describe('US-025 duplicates and conflicts (RULE-020)', () => {
  it('US-025 TC-078 EC-031 a duplicate is flagged with a link and stored only after keep both', async () => {
    const vat = await created({ body: 'VAT in KSA is 15%', scope: 'shared' });
    const res = await create({ body: 'vat in KSA is 15% ', scope: 'shared' });
    expect(res.status).toBe(409);
    const problem = (await res.json()) as {
      code: string;
      candidates: { kbItemId: string; flag: string; excerpt: string }[];
    };
    expect(contractErrors('Problem', problem)).toEqual([]);
    expect(problem.code).toBe('KB_DUPLICATE_OR_CONFLICT');
    expect(problem.candidates).toEqual([
      { kbItemId: vat.id, flag: 'duplicate', excerpt: 'VAT in KSA is 15%' },
    ]);
    expect(await items()).toHaveLength(1);
    await created({ body: 'vat in KSA is 15% ', scope: 'shared', resolution: { action: 'keep_both' } });
    expect(await items()).toHaveLength(2);
  });

  it('US-025 TC-079 EC-032 a conflict stores nothing until the owner chooses keep both, replace or discard', async () => {
    const old = await created({ body: 'VAT in KSA is 15%', scope: 'shared' });
    const res = await create({ body: 'VAT in KSA is 5%', scope: 'shared' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { candidates: unknown[] }).candidates).toEqual([
      { kbItemId: old.id, flag: 'conflict', excerpt: 'VAT in KSA is 15%' },
    ]);
    expect(await items()).toHaveLength(1);

    const discard = await create({
      body: 'VAT in KSA is 5%',
      scope: 'shared',
      resolution: { action: 'discard' },
    });
    expect(discard.status).toBe(204);
    expect(await items()).toHaveLength(1);

    const replaced = await created({
      body: 'VAT in KSA is 5%',
      scope: 'shared',
      resolution: { action: 'replace', replaceItemId: old.id },
    });
    expect((await items()).map((i) => i.id)).toEqual([replaced.id]);
    const trash = (await (await call(listTrash, apiRequest('GET', '/trash', { cookie }))).json()) as {
      items: { id: string }[];
    };
    expect(trash.items.map((t) => t.id)).toContain(old.id); // the replaced item is restorable

    const bad = await create({
      body: 'y',
      scope: 'shared',
      resolution: { action: 'replace', replaceItemId: randomUUID() },
    });
    expect(bad.status).toBe(400);
    const missing = await create({ body: 'y', scope: 'shared', resolution: { action: 'replace' } });
    expect(missing.status).toBe(400);
  });

  it('US-025 RULE-020 near matches are checked by the light model; scopes that do not overlap are not compared', async () => {
    await addConnection();
    const finance = await agentId('finance');
    const hr = await agentId('hr');
    await created({ body: 'Employees get thirty days of annual leave', scope: 'agents', agentIds: [hr] });
    // Different audience (Finance only vs HR only): no comparison, no AI call.
    await created({
      body: 'Employees get thirty days annual leave each year',
      scope: 'agents',
      agentIds: [finance],
    });
    expect(app.models.calls).toHaveLength(0);
    app.models.use({ chunks: ['CONFLICT'] });
    const res = await create({ body: 'Employees get twenty one days of annual leave', scope: 'shared' });
    expect(res.status).toBe(409);
    const flags = ((await res.json()) as { candidates: { flag: string }[] }).candidates.map((c) => c.flag);
    expect(flags).toContain('conflict');
    expect(app.models.calls[0]?.system).toContain('SAME');
    const [usage] = await app.db.query<{ job_kind: string }>(
      `select job_kind from public.ai_usage order by created_at desc limit 1`,
    );
    expect(usage?.job_kind).toBe('kb_conflict_check');
    app.models.use({ chunks: ['SAME'] });
    const same = await create({ body: 'Staff receive thirty days of yearly leave', scope: 'shared' });
    expect(((await same.json()) as { candidates: { flag: string }[] }).candidates[0]?.flag).toBe('duplicate');
    app.models.use({ chunks: ['DIFFERENT'] });
    expect((await create({ body: 'Employees get thirty days of sick leave', scope: 'shared' })).status).toBe(
      201,
    );
  });
});

describe('US-048 rate and correct answers (API-045, API-057, API-058)', () => {
  it('US-048 TC-152 one tap Good saves the rating', async () => {
    const { messageId } = await agentMessage();
    const res = await rate(messageId, { rating: 'good' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(contractErrors('Rating', body)).toEqual([]);
    expect(body).toEqual({ messageId, rating: 'good', proposalId: null });
    const [row] = await app.db.query<{ rating: string }>(
      `select rating from public.answer_rating where message_id = $1`,
      [messageId],
    );
    expect(row?.rating).toBe('good');
  });

  it('US-048 TC-153 RULE-048 a correction becomes a proposal and a KB item only after the owner confirms', async () => {
    const { messageId, threadId } = await agentMessage('finance');
    const finance = await agentId('finance');
    const res = await rate(messageId, { rating: 'needs_correction', correction: 'VAT in KSA is 15%' });
    const rating = (await res.json()) as { proposalId: string };
    expect(rating.proposalId).toEqual(expect.any(String));
    expect(await items()).toEqual([]); // nothing stored yet
    const [p] = await proposals();
    expect(p).toMatchObject({
      id: rating.proposalId,
      kind: 'kb_item',
      origin: 'correction',
      text: 'VAT in KSA is 15%',
      scope: 'agents',
      agentIds: [finance],
      targetAgentId: finance,
      flag: 'none',
      status: 'pending',
    });
    const accepted = await decision(p!.id, { decision: 'accept' });
    expect(accepted.status).toBe(200);
    const body = (await accepted.json()) as Proposal;
    expect(contractErrors('Proposal', body)).toEqual([]);
    expect(body.status).toBe('accepted');
    const [item] = await items();
    expect(item).toMatchObject({ body: 'VAT in KSA is 15%', sourceType: 'correction', agentIds: [finance] });
    const [stored] = await app.db.query<{ source_thread_id: string; resulting: string }>(
      `select k.source_thread_id, p.resulting_kb_item_id as resulting from public.kb_item k, public.proposal p where p.id = $1`,
      [p!.id],
    );
    expect(stored).toEqual({ source_thread_id: threadId, resulting: item!.id });
    // RULE-025: first decision wins.
    const late = await decision(p!.id, { decision: 'reject' });
    expect(late.status).toBe(409);
    expect(((await late.json()) as { code: string }).code).toBe('PROPOSAL_ALREADY_DECIDED');
    expect((await proposals('accepted')).map((x) => x.id)).toEqual([p!.id]);
  });

  it('US-048 TC-154 a confirmed instruction correction creates a new instruction version', async () => {
    const { messageId } = await agentMessage('business-analyst');
    const ba = await agentId('business-analyst');
    const [{ n: before }] = (await app.db.query<{ n: number }>(
      `select count(*)::int as n from public.agent_instruction_version where agent_id = $1`,
      [ba],
    )) as [{ n: number }];
    const res = await rate(messageId, {
      rating: 'needs_correction',
      correction: 'Always list assumptions first.',
      target: 'instruction_change',
    });
    const { proposalId } = (await res.json()) as { proposalId: string };
    const [p] = await proposals();
    expect(p).toMatchObject({ id: proposalId, kind: 'instruction_change', targetAgentId: ba });
    const ok = await decision(proposalId, {
      decision: 'accept',
      editedText: 'Always list your assumptions first.',
    });
    expect(ok.status).toBe(200);
    const versions = await app.db.query<{ text: string }>(
      `select text from public.agent_instruction_version where agent_id = $1 order by version_no desc`,
      [ba],
    );
    expect(versions).toHaveLength(before + 1);
    expect(versions[0]!.text).toMatch(/Correction from the owner:\nAlways list your assumptions first\.$/);
  });

  it('TD-056 DEF-015 accepting an instruction change and saving the version are one transaction', async () => {
    const { messageId } = await agentMessage('business-analyst');
    const ba = await agentId('business-analyst');
    const versions = async () =>
      (
        await app.db.query<{ n: number }>(
          `select count(*)::int as n from public.agent_instruction_version where agent_id = $1`,
          [ba],
        )
      )[0]!.n;
    const before = await versions();
    const res = await rate(messageId, {
      rating: 'needs_correction',
      correction: 'Always state the scope first.',
      target: 'instruction_change',
    });
    const { proposalId } = (await res.json()) as { proposalId: string };
    // The process stops right after the version was written (before anything else runs): nothing is kept.
    const deps = (app.container.kb as unknown as { deps: KbDeps }).deps;
    const realAppend = deps.appendInstructions;
    deps.appendInstructions = async (...args) => {
      await realAppend(...args);
      throw new Error('PROCESS_STOPPED');
    };
    try {
      expect((await decision(proposalId, { decision: 'accept' })).status).toBe(500);
    } finally {
      deps.appendInstructions = realAppend;
    }
    expect(await versions()).toBe(before);
    const [row] = await app.db.query<{ status: string; decided_at: Date | null }>(
      `select status, decided_at from public.proposal where id = $1`,
      [proposalId],
    );
    expect(row).toEqual({ status: 'pending', decided_at: null });
    // Accepted again later: exactly one new version.
    expect((await decision(proposalId, { decision: 'accept' })).status).toBe(200);
    expect(await versions()).toBe(before + 1);
  });

  it('US-048 RULE-047 an instruction correction that would exceed 8,000 characters stays pending', async () => {
    const { messageId } = await agentMessage('ux');
    const res = await rate(messageId, {
      rating: 'needs_correction',
      correction: 'x'.repeat(7_990),
      target: 'instruction_change',
    });
    const { proposalId } = (await res.json()) as { proposalId: string };
    const tooLong = await decision(proposalId, { decision: 'accept' });
    expect(tooLong.status).toBe(422);
    expect(((await tooLong.json()) as { code: string }).code).toBe('INSTRUCTIONS_TOO_LONG');
    expect((await proposals()).map((p) => p.id)).toEqual([proposalId]);
  });

  it('US-048 shared corrections, rejection, conflict-flagged proposals and validation', async () => {
    await created({ body: 'VAT in KSA is 5%', scope: 'shared' });
    const { messageId } = await agentMessage('finance');
    const res = await rate(messageId, {
      rating: 'needs_correction',
      correction: 'VAT in KSA is 15%',
      scope: 'shared',
    });
    const { proposalId } = (await res.json()) as { proposalId: string };
    const [p] = await proposals();
    expect(p).toMatchObject({ scope: 'shared', agentIds: [], flag: 'conflict' });
    const needsChoice = await decision(proposalId, { decision: 'accept' });
    expect(needsChoice.status).toBe(409);
    expect(((await needsChoice.json()) as { code: string; candidates: unknown[] }).candidates).toHaveLength(
      1,
    );
    const kept = await decision(proposalId, {
      decision: 'accept',
      conflictResolution: { action: 'keep_both' },
    });
    expect(kept.status).toBe(200);
    expect(await items()).toHaveLength(2);

    const second = await rate((await agentMessage()).messageId, {
      rating: 'needs_correction',
      correction: 'Zakat is 2.5%',
    });
    const rejected = await decision(((await second.json()) as { proposalId: string }).proposalId, {
      decision: 'reject',
    });
    expect(((await rejected.json()) as Proposal).status).toBe('rejected');

    expect((await rate(messageId, { rating: 'good', correction: 'x' })).status).toBe(400);
    const owner = await app.db.query<{ id: string }>(
      `insert into public.message (account_id, thread_id, author_type, content) select account_id, thread_id, 'owner', 'q' from public.message where id = $1 returning id`,
      [messageId],
    );
    expect((await rate(owner[0]!.id, { rating: 'good' })).status).toBe(404);
    expect((await decision(randomUUID(), { decision: 'accept' })).status).toBe(404);
  });

  it('US-027 RULE-024 a proposal older than 7 days expires and cannot be decided', async () => {
    const { messageId } = await agentMessage();
    const res = await rate(messageId, { rating: 'needs_correction', correction: 'Expiring fact 42' });
    const { proposalId } = (await res.json()) as { proposalId: string };
    await app.db.query(
      `update public.proposal set expires_at = $2::timestamptz - interval '1 second' where id = $1`,
      [proposalId, app.clock.now()],
    );
    const late = await decision(proposalId, { decision: 'accept' });
    expect(late.status).toBe(410);
    expect(((await late.json()) as { code: string }).code).toBe('PROPOSAL_EXPIRED');
    expect((await proposals('expired')).map((p) => p.id)).toEqual([proposalId]);
    expect((await decision(proposalId, { decision: 'accept' })).status).toBe(410);
  });

  it('US-027 API-059 accept all stores plain and duplicate proposals and returns conflicts for a choice', async () => {
    await created({ body: 'Rent is 1200 SAR', scope: 'shared' });
    await created({ body: 'Office is in Riyadh', scope: 'shared' });
    const ids: string[] = [];
    for (const text of ['Rent is 1500 SAR', 'Office is in Riyadh', 'New hire starts in March']) {
      const { messageId } = await agentMessage();
      const r = await rate(messageId, { rating: 'needs_correction', correction: text, scope: 'shared' });
      ids.push(((await r.json()) as { proposalId: string }).proposalId);
    }
    const res = await call(
      bulkDecision,
      apiRequest('POST', '/kb/proposals/bulk-decision', { cookie, body: { decision: 'accept_all' } }),
    );
    const body = await res.json();
    expect(contractErrors('BulkDecisionResult', body)).toEqual([]);
    const sorted = (b: { decided: string[]; alreadyDecided: string[]; needsResolution: string[] }) => ({
      decided: [...b.decided].sort(),
      alreadyDecided: [...b.alreadyDecided].sort(),
      needsResolution: b.needsResolution,
    });
    expect(sorted(body)).toEqual({
      decided: [ids[1]!, ids[2]!].sort(),
      alreadyDecided: [],
      needsResolution: [ids[0]],
    });
    const again = await call(
      bulkDecision,
      apiRequest('POST', '/kb/proposals/bulk-decision', {
        cookie,
        body: { decision: 'reject_all', proposalIds: ids },
      }),
    );
    expect(sorted(await again.json())).toEqual({
      decided: [ids[0]],
      alreadyDecided: [ids[1]!, ids[2]!].sort(),
      needsResolution: [],
    });
  });
});

describe('US-046 knowledge from an uploaded document (API-056)', () => {
  /** A ready knowledge file; `agentIds` makes it a file for those agents only (CR-009 RULE-076). */
  async function readyDocument(
    text: string,
    name = 'HR policy.txt',
    agentIds: string[] = [],
  ): Promise<string> {
    const id = randomUUID();
    await app.db.transaction(async (tx) => {
      await tx.query(
        `insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, status,
           purpose, access_scope)
         values ($1, $2, $3, $4, 'text/plain', 10, 'documents/x', 'ready', 'knowledge', $5)`,
        [
          id,
          app.owner.accountId,
          randomUUID().replace(/-/g, '').padEnd(64, '0'),
          name,
          agentIds.length > 0 ? 'agents' : 'shared',
        ],
      );
      for (const agent of agentIds) {
        await tx.query(
          `insert into public.document_agent (account_id, document_id, agent_id) values ($1, $2, $3)`,
          [app.owner.accountId, id, agent],
        );
      }
    });
    await app.db.query(
      `insert into public.document_chunk (account_id, document_id, chunk_no, content) values ($1, $2, 0, $3)`,
      [app.owner.accountId, id, text],
    );
    return id;
  }

  async function index(body: Record<string, unknown>): Promise<Response> {
    return call(
      fromDocument,
      apiRequest('POST', '/kb/items/from-document', {
        cookie,
        body,
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
  }

  it('US-046 TC-147 US-059 TC-220 a knowledge file for HR only becomes HR-scoped KB items', async () => {
    const hr = await agentId('hr');
    const documentId = await readyDocument('Annual leave is 30 working days.', 'HR policy.txt', [hr]);
    const res = await index({ documentId, validUntil: '2027-12-31' });
    expect(res.status).toBe(202);
    const accepted = await res.json();
    expect(contractErrors('JobAccepted', accepted)).toEqual([]);
    await app.settle();
    const [item] = await items();
    expect(item).toMatchObject({
      title: 'HR policy.txt',
      sourceType: 'upload',
      scope: 'agents',
      agentIds: [hr],
      validUntil: '2027-12-31',
    });
    const [job] = await app.db.query<{ status: string; kind: string }>(
      `select status, kind from ops.job where id = $1`,
      [(accepted as { jobId: string }).jobId],
    );
    expect(job).toEqual({ status: 'succeeded', kind: 'kb.from_document' });
  });

  it('US-046 TC-148 RULE-020 sections that duplicate existing items become flagged proposals, not items', async () => {
    const existing = await created({ body: 'Annual leave is 30 working days.', scope: 'shared' });
    const documentId = await readyDocument('Annual leave is 30 working days.');
    await index({ documentId, scope: 'shared' });
    await app.settle();
    expect((await items()).map((i) => i.id)).toEqual([existing.id]);
    const [p] = await proposals();
    expect(p).toMatchObject({ origin: 'upload', flag: 'duplicate', relatedKbItemId: existing.id });
  });

  it('US-046 the document must exist and be ready', async () => {
    expect((await index({ documentId: randomUUID(), scope: 'shared' })).status).toBe(404);
    const id = await readyDocument('x');
    await app.db.query(`update public.document set status = 'processing' where id = $1`, [id]);
    expect((await index({ documentId: id, scope: 'shared' })).status).toBe(409);
  });
});

describe('US-024 RULE-018 chat history retention', () => {
  async function threadIdle(days: number, pinned = false): Promise<string> {
    const [row] = await app.db.query<{ id: string }>(
      // CR-012: pinned_at goes with pinned (thread_pinned_at_matches).
      `insert into public.thread (account_id, title, pinned, pinned_at, last_message_at)
       values ($1, $2, $3, case when $3 then $4::timestamptz end, $4::timestamptz - make_interval(days => $5))
       returning id`,
      [app.owner.accountId, `Idle ${days}`, pinned, app.clock.now(), days],
    );
    return row!.id;
  }

  it('US-024 TC-076 day 357: nothing; day 358: notice; day 365: purged (nightly job, DEV-39)', async () => {
    await app.db.query(`update public.owner_settings set retention_days = 365`);
    const d357 = await threadIdle(357);
    const d358 = await threadIdle(358);
    await threadIdle(365); // purged
    // Reading the list no longer purges: the nightly retention job does.
    expect((await call(listThreads, apiRequest('GET', '/threads', { cookie }))).status).toBe(200);
    expect((await app.db.query(`select id from public.thread`)).length).toBe(3);
    await app.tick();
    const [nightly] = await app.db.query<{ status: string }>(
      `select status from ops.job where kind = 'maintenance.nightly'`,
    );
    expect(nightly?.status).toBe('succeeded');
    const left = await app.db.query<{ id: string }>(`select id from public.thread`);
    expect(left.map((r) => r.id).sort()).toEqual([d357, d358].sort());
    const notices = await app.db.query<{ source_id: string; type: string; link: string }>(
      `select source_id, type, link from public.notification where source_type = 'thread_purge'`,
    );
    expect(notices).toEqual([{ source_id: d358, type: 'system_alert', link: `/chat/${d358}` }]);
    // Once per thread.
    expect(await app.container.chat.applyRetention(app.owner.accountId)).toEqual({ noticed: 0, purged: 0 });
  });

  it('US-024 TC-077 pinned threads are kept past retention', async () => {
    await app.db.query(`update public.owner_settings set retention_days = 30`);
    const pinned = await threadIdle(400, true);
    expect(await app.container.chat.applyRetention(app.owner.accountId)).toEqual({ noticed: 0, purged: 0 });
    expect((await app.db.query(`select id from public.thread where id = $1`, [pinned])).length).toBe(1);
    await app.db.query(`update public.owner_settings set retention_days = 365`);
  });
});
