import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as fromDocument } from '@/app/api/v1/kb/items/from-document/route';
import { POST as createItem } from '@/app/api/v1/kb/items/route';
import { setContainerForTests } from '@/app/_server/container';

import { contractErrors } from '../support/openapi';
import { apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * DEF-029 (staging, 2026-12-04): "Add to knowledge" for one document created several `kb.from_document` jobs,
 * and a long document ran past the run timeout (RUN_TIMEOUT, retried from the first section, then dead).
 * US-046 / API-056 with RULE-016 and RULE-020; DEV-103 (re-adding a file skips parts already stored from it).
 * A run budget of 0 ms makes every run index exactly one section and hand over (TD-016 pattern, made visible).
 */
let app: TestApp;
let cookie: string;

/** Section texts with no numbers and little overlap, so RULE-020 finds nothing between them. */
const SECTIONS = [
  'Annual leave for employees is thirty working days.',
  'Remote work requires written approval from the line manager.',
  'Travel expenses are reimbursed after receipts are submitted.',
  'Probation lasts ninety calendar days for new joiners.',
  'Laptops must be returned to the IT desk on the final day.',
  'Medical insurance covers spouses and children under eighteen.',
];

beforeAll(async () => {
  app = await createTestApp({}, { runnerOptions: { runBudgetMs: 0 } });
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.settle();
  app.models.reset();
  await app.db.query(`delete from public.proposal`);
  await app.db.query(`delete from public.kb_item`);
  await app.db.query(`delete from public.document`);
  await app.db.query(`delete from ops.job`);
  await app.db.query(`delete from ops.idempotency_key`);
  await app.db.query(`delete from ops.rate_limit_bucket`);
});

async function agentId(slug: string): Promise<string> {
  const [row] = await app.db.query<{ id: string }>(`select id from public.agent where slug = $1`, [slug]);
  return row!.id;
}

/** A ready document whose extracted text has one chunk (section) per entry. */
async function readyDocument(sections: string[], name = 'BA_SKILL.md'): Promise<string> {
  const id = randomUUID();
  await app.db.query(
    `insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, status, purpose)
     values ($1, $2, $3, $4, 'text/markdown', 10, 'documents/x', 'ready', 'knowledge')`,
    [id, app.owner.accountId, randomUUID().replace(/-/g, '').padEnd(64, '0'), name],
  );
  for (const [i, content] of sections.entries()) {
    await app.db.query(
      `insert into public.document_chunk (account_id, document_id, chunk_no, content) values ($1, $2, $3, $4)`,
      [app.owner.accountId, id, i, content],
    );
  }
  return id;
}

async function addToKnowledge(body: Record<string, unknown>): Promise<Response> {
  return call(
    fromDocument,
    apiRequest('POST', '/kb/items/from-document', {
      cookie,
      body,
      // The browser sent a new key per click on staging; the server must not rely on it.
      headers: { 'idempotency-key': randomUUID() },
    }),
  );
}

async function accepted(body: Record<string, unknown>): Promise<string> {
  const res = await addToKnowledge(body);
  expect(res.status).toBe(202);
  const json = (await res.json()) as { jobId: string };
  expect(contractErrors('JobAccepted', json)).toEqual([]);
  return json.jobId;
}

/** Holds job starts (as if the request's background run had not begun yet) until `release()`. */
function holdStarts(): { release: () => Promise<void> } {
  const runner = app.container.jobs;
  const held: string[] = [];
  const original = runner.start.bind(runner);
  runner.start = (jobId: string) => void held.push(jobId);
  return {
    async release() {
      runner.start = original;
      for (const id of held) original(id);
      await app.settle();
    },
  };
}

const jobs = () =>
  app.db.query<{
    id: string;
    status: string;
    from_section: number | null;
    last_error_code: string | null;
  }>(
    `select id, status, (payload->>'fromSection')::int as from_section, last_error_code
     from ops.job where kind = 'kb.from_document' order by created_at, (payload->>'fromSection')::int nulls first`,
  );
const kbRows = () =>
  app.db.query<{ title: string; body: string; source_ref: string }>(
    `select title, body, source_ref from public.kb_item where trashed_at is null order by title`,
  );
/** What a Replace does (ENH-005, CR-009 RULE-077): the old file goes to the Trash, its items follow the new one. */
async function relink(from: string, to: string): Promise<void> {
  await app.db.transaction(async (tx) => {
    await tx.query(`update public.document set trashed_at = now() where id = $1`, [from]);
    await tx.query(`update public.kb_item set source_document_id = $2 where source_document_id = $1`, [
      from,
      to,
    ]);
  });
}
const proposalCount = async () =>
  Number((await app.db.query<{ n: number }>(`select count(*)::int as n from public.proposal`))[0]!.n);

describe('DEF-029 one add-to-knowledge job per document, scope and agents (API-056, US-046)', () => {
  it('DEF-029 a second add-to-knowledge for the same document and scope returns the running job', async () => {
    const documentId = await readyDocument(SECTIONS.slice(0, 2));
    const hold = holdStarts();
    const first = await accepted({ documentId, scope: 'shared' });
    // The job is queued (or running): a second click, with a new idempotency key, gets the same job.
    expect(await accepted({ documentId, scope: 'shared' })).toBe(first);
    await app.db.query(`update ops.job set status = 'running' where id = $1`, [first]);
    expect(await accepted({ documentId, scope: 'shared' })).toBe(first);
    await app.db.query(`update ops.job set status = 'queued' where id = $1`, [first]);
    expect(await jobs()).toHaveLength(1);
    await hold.release();
    expect((await kbRows()).map((r) => r.body)).toEqual(SECTIONS.slice(0, 2));
  });

  it('DEF-029 two concurrent add-to-knowledge requests create one job', async () => {
    const documentId = await readyDocument(SECTIONS.slice(0, 3));
    const hold = holdStarts();
    const ids = await Promise.all([
      accepted({ documentId, scope: 'shared' }),
      accepted({ documentId, scope: 'shared' }),
      accepted({ documentId, scope: 'shared' }),
    ]);
    expect(new Set(ids).size).toBe(1);
    expect(await jobs()).toHaveLength(1);
    await hold.release();
    expect(await kbRows()).toHaveLength(3);
    expect(await proposalCount()).toBe(0);
  });

  it('US-059 CR-009 one job per file: a scope sent with the request is ignored (the file decides, RULE-076)', async () => {
    const [hr, finance] = [await agentId('hr'), await agentId('finance')];
    const documentId = await readyDocument(SECTIONS.slice(0, 1));
    const hold = holdStarts();
    const shared = await accepted({ documentId, scope: 'shared' });
    expect(await accepted({ documentId, scope: 'agents', agentIds: [hr, finance] })).toBe(shared);
    expect(await accepted({ documentId })).toBe(shared);
    await hold.release();
    const [item] = await app.db.query<{ scope: string; source_document_id: string }>(
      `select scope, source_document_id from public.kb_item`,
    );
    expect(item).toEqual({ scope: 'shared', source_document_id: documentId });
  });

  it('DEF-029 once the job has finished, adding the document again starts a new job', async () => {
    const documentId = await readyDocument(SECTIONS.slice(0, 1));
    const first = await accepted({ documentId, scope: 'shared' });
    await app.settle();
    expect((await jobs()).map((j) => j.status)).toEqual(['succeeded']);
    const second = await accepted({ documentId, scope: 'shared' });
    expect(second).not.toBe(first);
    await app.settle();
  });
});

describe('DEF-029 a long document hands over between sections (TD-016 pattern)', () => {
  it('DEF-029 a long document hands over between sections and finishes without RUN_TIMEOUT', async () => {
    const documentId = await readyDocument(SECTIONS);
    await accepted({ documentId, scope: 'shared' });
    await app.settle();
    const chain = await jobs();
    // Budget 0: one section per run, each run hands the next section to a new job.
    expect(chain.map((j) => j.from_section ?? 0)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(chain.every((j) => j.status === 'succeeded' && j.last_error_code === null)).toBe(true);
    const rows = await kbRows();
    expect(rows.map((r) => r.body).sort()).toEqual([...SECTIONS].sort());
    expect(rows.map((r) => r.title)).toEqual(SECTIONS.map((_, i) => `BA_SKILL.md (${i + 1}/6)`).sort());
    expect(await proposalCount()).toBe(0);
  });

  it('DEF-029 a run starts at its fromSection (a retry restarts there, not at the first section)', async () => {
    const documentId = await readyDocument(SECTIONS.slice(0, 4));
    const [job] = await app.db.query<{ id: string }>(
      `insert into ops.job (account_id, kind, payload, max_attempts, run_at, created_at)
       values ($1, 'kb.from_document', $2::jsonb, 2, $3, $3) returning id`,
      [
        app.owner.accountId,
        JSON.stringify({ documentId, scope: 'shared', agentIds: [], fromSection: 2 }),
        app.clock.now(),
      ],
    );
    await app.container.jobs.runNow(job!.id);
    await app.settle();
    expect((await kbRows()).map((r) => r.body)).toEqual(SECTIONS.slice(2, 4));
    expect((await jobs()).map((j) => j.from_section)).toEqual([2, 3]);
  });
});

describe('DEF-029 / DEV-103 re-adding a file skips the parts already stored from it (RULE-020 otherwise unchanged)', () => {
  it('DEF-029 re-adding the same file skips sections already stored from it', async () => {
    const hr = await agentId('hr');
    const documentId = await readyDocument(SECTIONS.slice(0, 3));
    await accepted({ documentId, scope: 'agents', agentIds: [hr] });
    await app.settle();
    const before = await kbRows();
    expect(before).toHaveLength(3);
    // The same document again, and the same file uploaded again as its replacement (RULE-077: the old file's
    // items are linked to the new file).
    await accepted({ documentId, scope: 'agents', agentIds: [hr] });
    const again = await readyDocument(SECTIONS.slice(0, 3));
    await relink(documentId, again);
    await accepted({ documentId: again, scope: 'agents', agentIds: [hr] });
    await app.settle();
    expect(await kbRows()).toEqual(before);
    expect(await proposalCount()).toBe(0);
  });

  it('DEF-029 a new part of a re-added file is stored; the parts already stored are skipped', async () => {
    const first = await readyDocument(SECTIONS.slice(0, 2));
    await accepted({ documentId: first, scope: 'shared' });
    await app.settle();
    const updated = await readyDocument(SECTIONS.slice(0, 3));
    await relink(first, updated);
    await accepted({ documentId: updated, scope: 'shared' });
    await app.settle();
    expect((await kbRows()).map((r) => r.body).sort()).toEqual(SECTIONS.slice(0, 3).sort());
    expect(await proposalCount()).toBe(0);
  });

  it('DEF-029 RULE-020 a duplicate from a different source still becomes a proposal', async () => {
    const manual = await call(
      createItem,
      apiRequest('POST', '/kb/items', {
        cookie,
        body: { body: SECTIONS[0], scope: 'shared' },
        headers: { 'idempotency-key': randomUUID() },
      }),
    );
    expect(manual.status).toBe(201);
    const manualId = ((await manual.json()) as { id: string }).id;
    // A different file with the same text as an item stored from another file.
    const other = await readyDocument([SECTIONS[1]!], 'policy-2025.md');
    await accepted({ documentId: other, scope: 'shared' });
    await app.settle();

    const documentId = await readyDocument(SECTIONS.slice(0, 2));
    await accepted({ documentId, scope: 'shared' });
    await app.settle();
    expect(await kbRows()).toHaveLength(2);
    const proposals = await app.db.query<{ flag: string; origin: string; related_kb_item_id: string }>(
      `select flag, origin, related_kb_item_id from public.proposal order by text`,
    );
    expect(proposals).toHaveLength(2);
    expect(proposals.every((p) => p.flag === 'duplicate' && p.origin === 'upload')).toBe(true);
    expect(proposals.map((p) => p.related_kb_item_id)).toContain(manualId);
  });

  it('US-059 TC-241 RULE-076 after an access change the same file re-added is still skipped: its items follow the file', async () => {
    const hr = await agentId('hr');
    const documentId = await readyDocument(SECTIONS.slice(0, 1));
    await accepted({ documentId });
    await app.settle();
    await app.container.documents.setAccess(app.owner.accountId, documentId, {
      scope: 'agents',
      agentIds: [hr],
    });
    await accepted({ documentId });
    await app.settle();
    const items = await app.db.query<{ id: string; scope: string }>(`select id, scope from public.kb_item`);
    expect(items).toEqual([expect.objectContaining({ scope: 'agents' })]);
    expect(await proposalCount()).toBe(0);
  });
});
