import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterEach, describe, expect, it } from 'vitest';

import { MIGRATIONS_DIR, migrationFiles } from './support/db';

/**
 * CR-009 part 1 (TC-240): the migration 20261204000000_knowledge_files_and_attachments.sql on data shaped like
 * staging before it (owner decisions D-1, D-2, D-3 of 2026-12-04). Every earlier migration is applied, the old
 * data is inserted, then this migration runs.
 */
const CR009 = '20261204000000_knowledge_files_and_attachments.sql';

let db: PGlite | null = null;
afterEach(async () => {
  await db?.close();
  db = null;
});

async function beforeCr009(): Promise<PGlite> {
  const pg = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await pg.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles().filter((f) => f < CR009)) {
    await pg.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  }
  return pg;
}

async function applyCr009(pg: PGlite): Promise<void> {
  await pg.exec(readFileSync(path.join(MIGRATIONS_DIR, CR009), 'utf8'));
}

async function one<T>(pg: PGlite, sql: string, params: unknown[] = []): Promise<T> {
  return (await pg.query<T>(sql, params)).rows[0] as T;
}

async function id(pg: PGlite, sql: string, params: unknown[] = []): Promise<string> {
  return (await one<{ id: string }>(pg, sql, params)).id;
}

const sha = (n: number) => n.toString(16).padStart(64, '0');

async function seed(pg: PGlite) {
  const account = await id(pg, `insert into public.account (name) values ('Staging copy') returning id`);
  const agent = (slug: string) =>
    id(
      pg,
      `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar, is_builtin)
       values ($1, $2, $2, $2, 'r', 'r', true) returning id`,
      [account, slug],
    );
  const ba = await agent('business-analyst');
  const finance = await agent('finance');
  const thread = (trashed: boolean) =>
    id(pg, `insert into public.thread (account_id, title, trashed_at) values ($1, 't', $2) returning id`, [
      account,
      trashed ? new Date('2026-12-01T00:00:00Z') : null,
    ]);
  const t1 = await thread(false);
  const t2 = await thread(false);
  const t3 = await thread(true);
  const message = (threadId: string, at: string) =>
    id(
      pg,
      `insert into public.message (account_id, thread_id, author_type, content, created_at)
       values ($1, $2, 'owner', 'see file', $3) returning id`,
      [account, threadId, at],
    );
  let n = 0;
  const doc = async (filename: string, purpose: 'context' | 'knowledge', trashed = false) => {
    n += 1;
    const docId = await id(
      pg,
      `insert into public.document (account_id, sha256, filename, mime_type, size_bytes, storage_key, text_key,
         status, purpose, trashed_at)
       values ($1::uuid, $2, $3, 'text/markdown', 10, 'documents/' || $1::text || '/k' || $4::text,
         'doc-text/' || $1::text || '/k' || $4::text || '.txt', 'ready', $5, $6) returning id`,
      [account, sha(n), filename, n, purpose, trashed ? new Date('2026-12-02T00:00:00Z') : null],
    );
    await pg.query(
      `insert into public.document_chunk (account_id, document_id, chunk_no, content) values ($1, $2, 0, $3)`,
      [account, docId, `text of ${filename}`],
    );
    return docId;
  };
  const k1 = await doc('BA_SKILL.md', 'knowledge');
  const k2 = await doc('Pricing.md', 'knowledge');
  await doc('old.md', 'knowledge', true);
  await doc('old.md', 'knowledge', true);
  const c1 = await doc('contract.pdf', 'context');
  const c2 = await doc('scan.png', 'context');
  const c3 = await doc('stored-only.md', 'context');
  const link = (messageId: string, documentId: string) =>
    pg.query(
      `insert into public.message_document (account_id, message_id, document_id) values ($1, $2, $3)`,
      [account, messageId, documentId],
    );
  const m1 = await message(t1, '2026-11-30T10:00:00Z');
  const m2 = await message(t2, '2026-11-30T11:00:00Z');
  const m3 = await message(t3, '2026-11-30T12:00:00Z');
  await link(m1, c1);
  await link(m2, c1);
  await link(m3, c2);

  const item = async (body: string, sourceType: string, sourceRef: string | null, agents: string[] = []) => {
    return pg.transaction(async (tx) => {
      await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
      const row = await tx.query<{ id: string }>(
        `insert into public.kb_item (account_id, body, scope, source_type, source_ref, content_hash)
         values ($1, $2, $3, $4, $5, md5($2)) returning id`,
        [account, body, agents.length ? 'agents' : 'shared', sourceType, sourceRef],
      );
      const itemId = row.rows[0]!.id;
      for (const a of agents) {
        await tx.query(
          `insert into public.kb_item_agent (account_id, kb_item_id, agent_id) values ($1, $2, $3)`,
          [account, itemId, a],
        );
      }
      return itemId;
    });
  };
  const i1 = await item('Skill one', 'upload', 'BA_SKILL.md');
  const i2 = await item('Price one', 'upload', 'Pricing.md', [finance]);
  const i3 = await item('Old one', 'upload', 'old.md', [finance]);
  const i4 = await item('Manual one', 'manual', null, [finance]);
  const p1 = await id(
    pg,
    `insert into public.proposal (account_id, kind, origin, text, scope, source_ref, flag)
     values ($1, 'kb_item', 'upload', 'Skill two', 'shared', 'BA_SKILL.md', 'duplicate') returning id`,
    [account],
  );
  return { account, ba, finance, t1, t2, t3, k1, k2, c1, c2, c3, i1, i2, i3, i4, p1 };
}

describe('CR-009 migration on existing data (TC-240, D-1, D-2, D-3)', () => {
  it('TC-240 US-058 US-061 knowledge files become Business Analyst only, chat files become attachments, nothing is lost', async () => {
    db = await beforeCr009();
    const s = await seed(db);
    const before = await one<{ items: number; docs: number }>(
      db,
      `select (select count(*)::int from public.kb_item) as items, (select count(*)::int from public.document) as docs`,
    );
    await applyCr009(db);

    // D-2: every knowledge file (live or in the Trash, D-1 conversions included) is for the Business Analyst only.
    const files = await db.query<{
      filename: string;
      access_scope: string;
      agents: string[];
      trashed: boolean;
    }>(
      `select d.filename, d.access_scope, d.trashed_at is not null as trashed,
              array(select da.agent_id::text from public.document_agent da where da.document_id = d.id) as agents
       from public.document d where d.purpose = 'knowledge' order by d.filename, d.created_at`,
    );
    expect(files.rows.map((f) => f.filename)).toEqual([
      'BA_SKILL.md',
      'Pricing.md',
      'old.md',
      'old.md',
      'stored-only.md',
    ]);
    for (const f of files.rows) {
      expect(f.access_scope).toBe('agents');
      expect(f.agents).toEqual([s.ba]);
    }

    // D-1: the stored-only file is a knowledge file with no knowledge yet ("not added to knowledge yet").
    const stored = await one<{ purpose: string; thread_id: string | null; items: number }>(
      db,
      `select d.purpose, d.thread_id,
              (select count(*)::int from public.kb_item k where k.source_document_id = d.id) as items
       from public.document d where d.id = $1`,
      [s.c3],
    );
    expect(stored).toEqual({ purpose: 'knowledge', thread_id: null, items: 0 });

    // Chat files belong to the conversation of their first message; a second conversation gets its own copy.
    const c1 = await one<{ thread_id: string; purpose: string }>(
      db,
      `select thread_id, purpose from public.document where id = $1`,
      [s.c1],
    );
    expect(c1).toEqual({ thread_id: s.t1, purpose: 'context' });
    const copy = await one<{ id: string; storage_key: string; text_key: string; chunks: number }>(
      db,
      `select d.id, d.storage_key, d.text_key,
              (select count(*)::int from public.document_chunk c where c.document_id = d.id) as chunks
       from public.document d where d.thread_id = $1 and d.filename = 'contract.pdf'`,
      [s.t2],
    );
    expect(copy.id).not.toBe(s.c1);
    expect(copy.storage_key).toBe(`documents/${s.account}/${copy.id}`);
    expect(copy.text_key).toBe(`doc-text/${s.account}/${copy.id}.txt`);
    expect(copy.chunks).toBe(1);
    const linked = await one<{ document_id: string }>(
      db,
      `select md.document_id from public.message_document md join public.message m on m.id = md.message_id
       where m.thread_id = $1`,
      [s.t2],
    );
    expect(linked.document_id).toBe(copy.id);
    const job = await one<{ payload: { documentId: string; sourceDocumentId: string } }>(
      db,
      `select payload from ops.job where kind = 'document.copy_object'`,
    );
    expect(job.payload).toEqual({ documentId: copy.id, sourceDocumentId: s.c1 });

    // RULE-075: the attachment of the trashed conversation is in the Trash with it, with the same purge date.
    const c2 = await one<{ same: boolean; thread_id: string }>(
      db,
      `select d.thread_id, (d.trashed_at = t.trashed_at and d.purge_at = t.purge_at) as same
       from public.document d join public.thread t on t.id = d.thread_id where d.id = $1`,
      [s.c2],
    );
    expect(c2).toEqual({ thread_id: s.t3, same: true });

    // Items linked by file name where exactly one knowledge file matches; they follow the file (D-5).
    const items = await db.query<{
      id: string;
      source_document_id: string | null;
      scope: string;
      agents: string[];
    }>(
      `select k.id, k.source_document_id, k.scope,
              array(select ka.agent_id::text from public.kb_item_agent ka where ka.kb_item_id = k.id order by 1) as agents
       from public.kb_item k`,
    );
    const byId = new Map(items.rows.map((r) => [r.id, r]));
    expect(byId.get(s.i1)).toMatchObject({ source_document_id: s.k1, scope: 'agents', agents: [s.ba] });
    expect(byId.get(s.i2)).toMatchObject({ source_document_id: s.k2, scope: 'agents', agents: [s.ba] });
    // Two trashed "old.md": ambiguous, left unlinked with its own access.
    expect(byId.get(s.i3)).toMatchObject({ source_document_id: null, scope: 'agents', agents: [s.finance] });
    expect(byId.get(s.i4)).toMatchObject({ source_document_id: null, scope: 'agents', agents: [s.finance] });
    const p1 = await one<{ source_document_id: string; scope: string; agent_ids: string[] }>(
      db,
      `select source_document_id, scope, agent_ids::text[] as agent_ids from public.proposal where id = $1`,
      [s.p1],
    );
    expect(p1).toEqual({ source_document_id: s.k1, scope: 'agents', agent_ids: [s.ba] });

    // No item lost; documents only gained the per-conversation copy.
    const after = await one<{ items: number; docs: number }>(
      db,
      `select (select count(*)::int from public.kb_item) as items, (select count(*)::int from public.document) as docs`,
    );
    expect(after).toEqual({ items: before.items, docs: before.docs + 1 });
  });

  it('TC-240 D-3 two live knowledge files with the same name stop the migration with a list', async () => {
    db = await beforeCr009();
    const account = await id(db, `insert into public.account (name) values ('Two names') returning id`);
    await db.query(
      `insert into public.agent (account_id, slug, name_en, name_ar, role_en, role_ar, is_builtin)
       values ($1, 'business-analyst', 'BA', 'BA', 'r', 'r', true)`,
      [account],
    );
    for (const [i, name] of ['Plan.md', ' plan.md'].entries()) {
      await db.query(
        `insert into public.document (account_id, sha256, filename, mime_type, size_bytes, storage_key, purpose)
         values ($1, $2, $3, 'text/markdown', 10, 'k' || $2::text, 'knowledge')`,
        [account, sha(100 + i), name],
      );
    }
    await expect(applyCr009(db)).rejects.toThrow(/CR009_DUPLICATE_KNOWLEDGE_FILE_NAMES/);
    // Nothing of the migration stayed: the old duplicate index is still there.
    const index = await one<{ n: number }>(
      db,
      `select count(*)::int as n from pg_constraint where conname = 'document_sha256_uk'`,
    );
    expect(index.n).toBe(1);
  });
});
