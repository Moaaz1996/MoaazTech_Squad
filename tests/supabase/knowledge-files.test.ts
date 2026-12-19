import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSqlClient, postgresDb } from '@/lib/db/client';
import { enqueueJob } from '@/lib/jobs';
import type { ModelGateway } from '@/modules/ai';
import { DocumentService } from '@/modules/documents';
import type { TransferNoticeService } from '@/modules/privacy';

import { MemoryObjectStore } from '../support/memory-object-store';
import { MutableClock } from '../support/mutable-clock';
import { withTestUser } from './support/c1';

/**
 * CR-009 part 1 on a real Postgres (the version staging runs): the schema rules of migration
 * 20261204000000_knowledge_files_and_attachments.sql (data-model.md §2.6) — a knowledge file's access and the
 * items that follow it (RULE-076, D-5), chat attachments that follow their conversation (RULE-075), the purge
 * that keeps items (`on delete set null (source_document_id)`, RULE-064), and concurrent access changes through
 * a pool of real connections. Needs only SUPABASE_DB_URL (a database with this repository's migrations).
 */
const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error('SUPABASE_DB_URL is not set (run supabase status -o env)');

const sql = createSqlClient(withTestUser(url), 8);
const db = postgresDb(sql);
const clock = new MutableClock(new Date());
const documents = new DocumentService({
  db,
  clock,
  store: new MemoryObjectStore(clock),
  gateway: { primaryProvider: async () => null } as unknown as ModelGateway,
  notices: {} as TransferNoticeService,
  jobs: { enqueue: (tx, job) => enqueueJob(tx, job, clock.now()), start: () => undefined },
});
const account = randomUUID();
const other = randomUUID();
const agents: Record<string, string> = {};

beforeAll(async () => {
  await sql`insert into public.account (id, name) values (${account}, 'CR-009 CI'), (${other}, 'CR-009 other')`;
  for (const slug of ['hr', 'legal', 'finance', 'ux']) {
    const [row] = await sql<{ id: string }[]>`
      insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar, is_builtin)
      values (${account}, ${slug}, ${slug}, ${slug}, 'r', 'r', false) returning id`;
    agents[slug] = row!.id;
  }
  const [foreign] = await sql<{ id: string }[]>`
    insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar, is_builtin)
    values (${other}, 'hr', 'hr', 'hr', 'r', 'r', false) returning id`;
  agents.foreign = foreign!.id;
});
afterAll(async () => {
  for (const a of [account, other]) {
    await sql`delete from public.proposal where account_id = ${a}`;
    await sql`delete from public.kb_item where account_id = ${a}`;
    await sql`delete from public.document where account_id = ${a}`;
    await sql`delete from public.thread where account_id = ${a}`;
    await sql`delete from public.agent where account_id = ${a}`;
    await sql`delete from public.account where id = ${a}`;
  }
  await sql.end();
});

let n = 0;
async function knowledgeFile(agentIds: string[] = []): Promise<string> {
  n += 1;
  const id = randomUUID();
  await sql.begin(async (tx) => {
    await tx`
      insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, status,
        purpose, access_scope)
      values (${id}, ${account}, ${n.toString(16).padStart(64, '0')}, ${`file-${n}-${id}.md`}, 'text/markdown', 10,
        ${`documents/${account}/${id}`}, 'ready', 'knowledge', ${agentIds.length ? 'agents' : 'shared'})`;
    for (const agent of agentIds) {
      await tx`insert into public.document_agent (account_id, document_id, agent_id) values (${account}, ${id}, ${agent})`;
    }
  });
  return id;
}

async function fileItem(documentId: string, body: string, trashed = false): Promise<string> {
  return sql.begin(async (tx) => {
    await tx`select set_config('msq.kb_owner_action', 'on', true)`;
    const [row] = await tx<{ id: string }[]>`
      insert into public.kb_item (account_id, body, scope, source_type, source_ref, content_hash, source_document_id,
        trashed_at)
      values (${account}, ${body}, 'shared', 'upload', 'file.md', md5(${body}), ${documentId},
        ${trashed ? new Date() : null}) returning id`;
    return row!.id;
  });
}

async function itemAccess(documentId: string) {
  return sql<{ scope: string; agents: string[] }[]>`
    select k.scope, coalesce((select array_agg(ka.agent_id::text order by ka.agent_id::text)
                              from public.kb_item_agent ka where ka.kb_item_id = k.id), '{}') as agents
    from public.kb_item k where k.source_document_id = ${documentId} order by k.body`;
}

const fails = async (run: () => Promise<unknown>, message: string) => {
  await expect(run()).rejects.toMatchObject({ message: expect.stringContaining(message) });
};

describe('US-059 RULE-076 a knowledge file decides which agents use its items (real Postgres)', () => {
  it('US-059 TC-220 a file for chosen agents needs at least one agent of its own account', async () => {
    await fails(
      () =>
        sql`insert into public.document (account_id, sha256, filename, mime_type, size_bytes, storage_key, status, purpose,
              access_scope)
            values (${account}, ${'e'.repeat(64)}, 'none.md', 'text/markdown', 1, 'documents/none', 'ready', 'knowledge',
              'agents')`,
      'DOCUMENT_ACCESS_REQUIRES_AGENTS',
    );
    const id = await knowledgeFile([agents.hr!]);
    await fails(
      () =>
        sql`insert into public.document_agent (account_id, document_id, agent_id) values (${account}, ${id}, ${agents.foreign!})`,
      'foreign key',
    );
  });

  it('US-059 TC-221 TC-222 new items take the file access; a direct change is refused; a file change reaches every item', async () => {
    const id = await knowledgeFile([agents.hr!]);
    const live = await fileItem(id, 'a live item');
    await fileItem(id, 'b trashed item', true);
    expect(await itemAccess(id)).toEqual([
      { scope: 'agents', agents: [agents.hr] },
      { scope: 'agents', agents: [agents.hr] },
    ]);
    await fails(
      () => sql`update public.kb_item set scope = 'shared' where id = ${live}`,
      'KB_ACCESS_FOLLOWS_FILE',
    );
    await fails(
      () =>
        sql.begin(async (tx) => {
          await tx`select set_config('msq.kb_owner_action', 'on', true)`;
          await tx`insert into public.kb_item_agent (account_id, kb_item_id, agent_id) values (${account}, ${live}, ${agents.legal!})`;
        }),
      'KB_ACCESS_FOLLOWS_FILE',
    );
    const result = await documents.setAccess(account, id, {
      scope: 'agents',
      agentIds: [agents.legal!, agents.hr!],
    });
    expect(result.kbItemsUpdated).toBe(2);
    const both = [agents.hr!, agents.legal!].sort();
    expect(await itemAccess(id)).toEqual([
      { scope: 'agents', agents: both },
      { scope: 'agents', agents: both },
    ]);
    await documents.setAccess(account, id, { scope: 'shared' });
    expect(await itemAccess(id)).toEqual([
      { scope: 'shared', agents: [] },
      { scope: 'shared', agents: [] },
    ]);
  });

  it('US-059 EC-074 DEF-030 concurrent access changes leave every item exactly like the file', async () => {
    const id = await knowledgeFile([agents.hr!]);
    for (let i = 0; i < 5; i += 1) await fileItem(id, `item ${i}`);
    const choices = [
      [agents.hr!],
      [agents.legal!],
      [agents.finance!, agents.ux!],
      [agents.hr!, agents.legal!, agents.finance!],
      [agents.ux!],
      [agents.legal!, agents.ux!],
    ];
    // DEF-030: the race showed up only now and then, so the same burst runs several rounds.
    for (let round = 0; round < 10; round += 1) {
      const results = await Promise.allSettled(
        choices.map((agentIds) => documents.setAccess(account, id, { scope: 'agents', agentIds })),
      );
      expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
      const file = await documents.getAccess(account, id);
      const expected = [...file.agentIds!].sort();
      const items = await itemAccess(id);
      expect(items).toHaveLength(5);
      expect(items.map((i) => `${i.scope}:${i.agents.join()}`)).toEqual(
        Array(5).fill(`agents:${expected.join()}`),
      );
    }
  });

  it('US-058 TC-232 RULE-064 deleting a file for good keeps its items, unlinked and with their access', async () => {
    const id = await knowledgeFile([agents.finance!]);
    const item = await fileItem(id, 'kept after the purge');
    await sql`delete from public.document where id = ${id}`;
    const [row] = await sql<{ source_document_id: string | null; scope: string; trashed_at: Date | null }[]>`
      select source_document_id, scope, trashed_at from public.kb_item where id = ${item}`;
    expect(row).toEqual({ source_document_id: null, scope: 'agents', trashed_at: null });
  });
});

describe('US-061 RULE-074 RULE-075 chat attachments follow their conversation (real Postgres)', () => {
  it('US-061 TC-219 an attachment needs its conversation and cannot move to the Trash alone', async () => {
    const [thread] = await sql<{ id: string }[]>`
      insert into public.thread (account_id, title) values (${account}, 'chat') returning id`;
    await fails(
      () =>
        sql`insert into public.document (account_id, sha256, filename, mime_type, size_bytes, storage_key, status, purpose)
            values (${account}, ${'c'.repeat(64)}, 'a.md', 'text/markdown', 1, 'documents/a', 'ready', 'context')`,
      'document_purpose_thread_ck',
    );
    const [doc] = await sql<{ id: string }[]>`
      insert into public.document (account_id, sha256, filename, mime_type, size_bytes, storage_key, status, purpose,
        thread_id)
      values (${account}, ${'c'.repeat(64)}, 'a.md', 'text/markdown', 1, 'documents/a', 'ready', 'context', ${thread!.id})
      returning id`;
    await fails(
      () => sql`update public.document set trashed_at = now() where id = ${doc!.id}`,
      'ATTACHMENT_FOLLOWS_THREAD',
    );
    // With the conversation, in one transaction: allowed; deleting the conversation for good deletes the row.
    await sql.begin(async (tx) => {
      const at = new Date();
      await tx`update public.thread set trashed_at = ${at} where id = ${thread!.id}`;
      await tx`update public.document set trashed_at = ${at} where id = ${doc!.id}`;
    });
    await sql`delete from public.thread where id = ${thread!.id}`;
    expect(await sql`select 1 from public.document where id = ${doc!.id}`).toHaveLength(0);
  });
});
