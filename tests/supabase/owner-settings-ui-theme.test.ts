import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createSqlClient } from '@/lib/db/client';
import { UI_THEMES } from '@/lib/theme';
import { withTestUser } from './support/c1';

/**
 * CR-011 on a real Postgres (the version staging runs): migration 20261206000000_owner_settings_ui_theme.sql
 * (data-model.md §2.7). `owner_settings.ui_theme` defaults to `auto` and accepts only the themes of the list (CR-034: migration 20270120000000).
 * Needs only SUPABASE_DB_URL (a database with this repository's migrations).
 */
const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error('SUPABASE_DB_URL is not set (run supabase status -o env)');

const sql = createSqlClient(withTestUser(url), 2);
const account = randomUUID();

beforeAll(async () => {
  await sql`insert into public.account (id, name) values (${account}, 'CR-011 CI')`;
  await sql`insert into public.owner_settings (account_id) values (${account})`;
});
afterAll(async () => {
  await sql`delete from public.owner_settings where account_id = ${account}`;
  await sql`delete from public.account where id = ${account}`;
  await sql.end();
});

describe('CR-011 owner_settings.ui_theme (real Postgres)', () => {
  it('TC-243 FR-100 a new owner gets auto; the column is not null with default auto', async () => {
    const [row] = await sql<{ ui_theme: string }[]>`
      select ui_theme from public.owner_settings where account_id = ${account}`;
    expect(row!.ui_theme).toBe('auto');
    const [column] = await sql<{ is_nullable: string; column_default: string }[]>`
      select is_nullable, column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'owner_settings' and column_name = 'ui_theme'`;
    expect(column).toEqual({ is_nullable: 'NO', column_default: "'auto'::text" });
  });

  it('TC-243 FR-100 every theme of the list is stored (CR-034, TC-563); any other value or null is refused', async () => {
    for (const theme of UI_THEMES) {
      await sql`update public.owner_settings set ui_theme = ${theme} where account_id = ${account}`;
      const [row] = await sql<{ ui_theme: string }[]>`
        select ui_theme from public.owner_settings where account_id = ${account}`;
      expect(row!.ui_theme).toBe(theme);
    }
    await expect(
      sql`update public.owner_settings set ui_theme = 'Dark' where account_id = ${account}`,
    ).rejects.toMatchObject({ message: expect.stringContaining('owner_settings_ui_theme_check') });
    await expect(
      sql`update public.owner_settings set ui_theme = null where account_id = ${account}`,
    ).rejects.toMatchObject({ message: expect.stringContaining('null') });
  });
});
