import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { publicPlans } from '@/app/_server/public-plans';
import type { GlobalDb } from '@/lib/db/types';

import { createTestApp, type TestApp } from './support/app';
import { pgliteGlobalDb } from './support/pglite-db';

/** CR-033 (US-164, FR-184, RULE-167, SEC-100): what the price page reads. */
let app: TestApp;
let db: GlobalDb;

const addPlan = async (code: string, values: Record<string, unknown> = {}) => {
  const all = {
    code,
    name_en: code,
    name_ar: `ع ${code}`,
    kind: 'paid',
    account_type: 'individual',
    seat_limit: 1,
    invitations_per_day: 0,
    enabled_agent_limit: 3,
    platform_search_monthly_limit: 200,
    active_task_limit: 5,
    storage_quota_bytes: 1024 ** 3,
    ...values,
  };
  const keys = Object.keys(all);
  const [row] = await app.db.query<{ id: string }>(
    `insert into platform.plan (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
    Object.values(all),
  );
  return row!.id;
};

beforeAll(async () => {
  app = await createTestApp();
  db = pgliteGlobalDb(app.pg);
}, 120_000);
afterAll(async () => app.close());

describe('TC-559, TC-560 the plans of the price page', () => {
  it('US-164 every paid plan is there with the next visit, the default trial first', async () => {
    const before = await publicPlans(db);
    expect(before!.map((p) => p.kind)).toEqual(['trial']);
    const pro = await addPlan('PRO-SECRET', { name_en: 'Pro' });
    await addPlan('TEAM-SECRET', { name_en: 'Team', account_type: 'organization', seat_limit: 5 });
    await addPlan('OLD-SECRET', { name_en: 'Old', archived_at: new Date() });
    await addPlan('TRIAL-SECRET', { name_en: 'Other trial', kind: 'trial', trial_days: 90 });
    await app.db.query(
      `insert into platform.plan_price (plan_id, period, amount_minor) values ($1, 'month', 5000), ($1, 'year', 50000)`,
      [pro],
    );
    const plans = (await publicPlans(db))!;
    expect(plans.map((p) => p.nameEn)).toEqual([before![0]!.nameEn, 'Pro', 'Team']);
    expect(plans[1]).toMatchObject({
      kind: 'paid',
      accountType: 'individual',
      nameAr: 'ع PRO-SECRET',
      seatLimit: 1,
      agentLimit: 3,
      searchLimit: 200,
      taskLimit: 5,
      storageBytes: 1024 ** 3,
      prices: [
        { period: 'month', listPriceMinor: 5000, discountPercent: 0, priceMinor: 5000, discountEndsOn: null },
        { period: 'year', listPriceMinor: 50_000, priceMinor: 50_000 },
      ],
    });
    expect(plans[2]!.prices).toEqual([]); // EC-339
  });

  it('SEC-100 no code, no id, no agent of one customer, and nobody else may ask', async () => {
    const rows = await db.query<Record<string, unknown>>('select * from app.public_plans()');
    expect(Object.keys(rows[0]!).sort()).toEqual(
      ['account_type', 'agent_limit', 'agents', 'kind', 'name_ar', 'name_en', 'prices', 'search_limit']
        .concat(['seat_limit', 'storage_bytes', 'task_limit', 'trial_days'])
        .sort(),
    );
    expect(JSON.stringify(rows.map((r) => ({ ...r, name_ar: '' })))).not.toMatch(
      /SECRET|[0-9a-f]{8}-[0-9a-f]{4}/,
    );
    for (const role of ['msq_app', 'msq_staff'])
      await expect(
        app.pg.transaction(async (tx) => {
          await tx.exec(`set local role ${role}`);
          await tx.query('select * from app.public_plans()');
        }),
        role,
      ).rejects.toThrow(/permission denied/);
  });

  it('EC-338 the page goes on when the database does not answer', async () => {
    const away = { query: () => Promise.reject(new Error('away')) } as unknown as GlobalDb;
    expect(await publicPlans(away)).toBeNull();
  });
});
