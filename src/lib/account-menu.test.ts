import { describe, expect, it } from 'vitest';

import { accountMenuItems, type AccountMenuSource } from './account-menu';

const account = (accountId: string, name: string | null, createdAt: string): AccountMenuSource => ({
  accountId,
  type: name === null ? 'individual' : 'organization',
  name,
  role: 'owner',
  state: 'active',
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
});
