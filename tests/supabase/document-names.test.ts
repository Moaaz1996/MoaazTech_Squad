import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSqlClient, postgresDb } from '@/lib/db/client';
import { AppError } from '@/lib/errors';
import { enqueueJob } from '@/lib/jobs';
import type { ModelGateway } from '@/modules/ai';
import { DocumentService } from '@/modules/documents';
import type { TransferNoticeService } from '@/modules/privacy';

import { MemoryObjectStore } from '../support/memory-object-store';
import { MutableClock } from '../support/mutable-clock';
import { withTestUser } from './support/c1';

/**
 * ENH-005 on a real Postgres (PGlite runs one transaction at a time, so it cannot show a race): concurrent
 * uploads and restores of one knowledge file name through a pool of real connections. The transaction-scoped
 * advisory lock on the normalised name must let exactly one of them claim it. Needs only SUPABASE_DB_URL (a
 * database with this repository's migrations).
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
  // No AI connection: no transfer notice to check (RULE-012 is covered by the integration tests).
  gateway: { primaryProvider: async () => null } as unknown as ModelGateway,
  notices: {} as TransferNoticeService,
  jobs: { enqueue: (tx, job) => enqueueJob(tx, job, clock.now()), start: () => undefined },
});
const account = randomUUID();

beforeAll(async () => {
  await sql`insert into public.account (id, name) values (${account}, 'ENH-005 CI')`;
});
afterAll(async () => {
  await sql`delete from ops.job where account_id = ${account}`;
  await sql`delete from public.document where account_id = ${account}`;
  await sql`delete from public.account where id = ${account}`;
  await sql.end();
});

function input(filename: string, text: string) {
  const bytes = Buffer.from(text);
  return {
    filename,
    mimeType: 'text/markdown',
    sizeBytes: bytes.byteLength,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    purpose: 'knowledge' as const,
  };
}

const nameTaken = (r: PromiseSettledResult<unknown>) =>
  r.status === 'rejected' && r.reason instanceof AppError && r.reason.code === 'DOCUMENT_NAME_EXISTS';

describe('ENH-005 one live document per file name under concurrency (real Postgres)', () => {
  it('TC-230 ENH-005 eight concurrent uploads of one name (any case): exactly one gets an upload URL', async () => {
    const names = ['Race.md', 'race.md', 'RACE.md', ' race.md', 'RaCe.md', 'race.MD', 'race.md ', 'Race.MD'];
    const results = await Promise.allSettled(
      names.map((name, i) => documents.createUploadUrl(account, input(name, `race ${i}`))),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(nameTaken)).toHaveLength(names.length - 1);
    const [row] = await sql<{ n: number }[]>`
      select count(*)::int as n from public.document
      where account_id = ${account} and trashed_at is null and lower(btrim(filename)) = 'race.md'`;
    expect(row!.n).toBe(1);
  });

  it('TC-230 ENH-005 a restore and uploads of the same name at the same time: exactly one succeeds', async () => {
    const first = await documents.createUploadUrl(account, input('Restore.md', 'restore 0'));
    await documents.trash(account, first.body.document.id);
    const results = await Promise.allSettled([
      documents.restore(account, first.body.document.id),
      ...[1, 2, 3].map((i) => documents.createUploadUrl(account, input('restore.md', `restore ${i}`))),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(nameTaken)).toHaveLength(3);
  });
});
