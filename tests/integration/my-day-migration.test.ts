import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { unaccent } from '@electric-sql/pglite/contrib/unaccent';
import { afterEach, expect, it } from 'vitest';

import { migrationFiles, MIGRATIONS_DIR, seedAccount } from './support/db';

/** CR-043, TC-591 (RULE-192, EC-385): the notes from before My day become tasks without a date; nothing is lost. */

const MIGRATION = '20270128000000_wave_c_my_day.sql';
let db: PGlite;
afterEach(async () => db.close());
const rows = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;

it('TC-591 EC-385 live notes become tasks with their text, owner and time; notes of the Trash stay there', async () => {
  db = await PGlite.create({ extensions: { pg_trgm, pgcrypto, unaccent } });
  await db.exec(readFileSync(path.join(import.meta.dirname, 'support/supabase-shim.sql'), 'utf8'));
  for (const file of migrationFiles().filter((f) => f < MIGRATION))
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
  const own = await seedAccount(db, 'Own', 'own@example.test');
  const leaving = await seedAccount(db, 'Leaving', 'leaving@example.test');
  const note = async (body: string, over: { account?: typeof own; trashed?: boolean; via?: string } = {}) => {
    const { account = own, trashed = false, via = 'web' } = over;
    const [row] = await rows<{ id: string }>(
      `insert into public.note (account_id, owner_user_id, body, created_via, created_at, updated_at, trashed_at)
       values ($1, $2, $3, $4, '2026-12-01T08:00:00Z', '2026-12-02T08:00:00Z', case when $5 then now() end) returning id`,
      [account.accountId, account.userId, body, via, trashed],
    );
    return row!.id;
  };
  const line = 'x'.repeat(301);
  const ids = {
    short: await note('  Buy paper \n'),
    long: await note('\n\nCall the bank\nabout the loan', { via: 'telegram' }),
    wide: await note(line, { via: 'voice' }),
    arabic: await note('اجتماع الميزانية\nيوم الأحد', { via: 'chat' }),
    trashed: await note('In the Trash', { trashed: true }),
    leaving: await note('Being deleted', { account: leaving }),
  };
  await db.query(
    `insert into public.task (account_id, owner_user_id, title, status, updated_at) values ($1, $2, 'Done before', 'done', '2026-12-03T08:00:00Z')`,
    [own.accountId, own.userId],
  );
  await db.query(`update public.account set status = 'deleting' where id = $1`, [leaving.accountId]);

  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, MIGRATION), 'utf8'));

  const tasks = await rows<Record<string, unknown>>(
    `select id, owner_user_id, title, details, created_via, due_at, status, created_at from public.task where title <> 'Done before'`,
  );
  const made = {
    owner_user_id: own.userId,
    due_at: null,
    status: 'todo',
    created_at: new Date('2026-12-01T08:00:00Z'),
  };
  expect(tasks).toHaveLength(4);
  expect(tasks).toEqual(
    expect.arrayContaining([
      { ...made, id: ids.short, title: 'Buy paper', details: null, created_via: 'web' },
      {
        ...made,
        id: ids.long,
        title: 'Call the bank',
        details: '\n\nCall the bank\nabout the loan',
        created_via: 'telegram',
      },
      { ...made, id: ids.wide, title: line.slice(0, 300), details: line, created_via: 'voice' },
      {
        ...made,
        id: ids.arabic,
        title: 'اجتماع الميزانية',
        details: 'اجتماع الميزانية\nيوم الأحد',
        created_via: 'chat',
      },
    ]),
  );
  expect(await rows(`select done_at from public.task where title = 'Done before'`)).toEqual([
    { done_at: new Date('2026-12-03T08:00:00Z') },
  ]);
  // The old rows are still there, so the change can be taken back; a task that is deleted for good takes its own with it.
  expect(await rows(`select 1 from public.note`)).toHaveLength(6);
  await db.query(`delete from public.task where id = $1`, [ids.long]);
  const left = await rows<{ id: string }>(`select id from public.note`);
  expect(left.map((n) => n.id)).not.toContain(ids.long);
  expect(left).toHaveLength(5);
});
