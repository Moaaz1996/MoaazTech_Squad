import { describe, expect, it } from 'vitest';

import { accountMenuItems, accountStatus, type AccountMenuSource } from './account-menu';

const account = (accountId: string, name: string | null, createdAt: string): AccountMenuSource => ({
  accountId,
  type: name === null ? 'individual' : 'organization',
  name,
  role: 'owner',
  state: 'active',
  subscription: { status: 'trial', live: true },
  createdAt,
});

describe('CR-020 C2 the account list of the menu', () => {
  it('US-105 TC-397 EC-223 shows the creation date only for organizations with the same name', () => {
    const items = accountMenuItems(
      [
        account('1', null, '2026-12-01'),
        account('2', 'Alpha Co', '2026-12-02'),
        account('3', 'alpha co', '2026-12-03'),
        account('4', 'Beta LLC', '2026-12-04'),
      ],
      (iso) => `on ${iso}`,
    );
    expect(items.map((i) => i.created)).toEqual([null, 'on 2026-12-02', 'on 2026-12-03', null]);
    expect(items[0]?.name).toBeNull();
  });

  it('US-114 US-127 RULE-119 RULE-132 tells waiting, read-only and an ended plan apart', () => {
    const status = (state: AccountMenuSource['state'], subscription: AccountMenuSource['subscription']) =>
      accountStatus({ state, subscription });
    expect(status('read_only', { status: 'none', live: false })).toBe('waiting');
    expect(status('read_only', { status: 'trial', live: true })).toBe('read_only');
    expect(status('active', { status: 'trial', live: true })).toBe('active');
    expect(status('active', { status: 'expired', live: false })).toBe('plan_ended');
    expect(status('deactivated', { status: 'trial', live: true })).toBe('deactivated');
  });
});
