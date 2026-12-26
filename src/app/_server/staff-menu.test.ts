import { describe, expect, it } from 'vitest';

import { staffMenu } from './staff-menu';
import type { StaffUser } from '@/modules/staff-auth';

import { activeStaffItem } from '@/lib/staff-menu';

const user = (over: Partial<StaffUser>) =>
  ({ role: 'operations', isPlatformOwner: false, permissions: [], ...over }) as StaffUser;
const keys = (u: StaffUser) => staffMenu(u).map((i) => i.key);

describe('CR-022 FR-156 the menu of the admin portal', () => {
  it('RULE-141 shows only the built pages the person may open', () => {
    expect(keys(user({ role: 'platform_owner', isPlatformOwner: true }))).toEqual([
      'dashboard',
      'accounts',
      'agents',
      'plans',
      'ai',
      'searches',
      'errors',
      'staff',
      'audit',
      'settings',
      'chat',
      'knowledge',
      'coordinator',
      'notifications',
    ]);
    expect(keys(user({ permissions: ['accounts.view'] }))).toEqual([
      'dashboard',
      'accounts',
      'plans',
      'ai',
      'settings',
    ]);
    expect(keys(user({ permissions: ['catalogue.manage'] }))).toEqual([
      'dashboard',
      'agents',
      'plans',
      'settings',
    ]);
    expect(keys(user({}))).toEqual(['dashboard', 'plans', 'settings']);
  });

  it('US-158 "My workspace" is a group of its own, for the platform owner only', () => {
    const items = staffMenu(user({ role: 'platform_owner', isPlatformOwner: true }));
    expect(items.filter((i) => i.group === 'workspace').map((i) => i.href)).toEqual([
      '/admin/workspace/chat',
      '/admin/workspace/knowledge',
      '/admin/workspace/coordinator',
      '/admin/workspace/notifications',
    ]);
    expect(activeStaffItem(items, '/admin/workspace/chat/42')).toBe('/admin/workspace/chat');
    expect(staffMenu(user({ permissions: ['catalogue.manage'] })).some((i) => i.group)).toBe(false);
  });

  it('FR-156 marks the item of the page; the dashboard only on its own address', () => {
    const items = staffMenu(user({ role: 'platform_owner', isPlatformOwner: true }));
    expect(activeStaffItem(items, '/admin')).toBe('/admin');
    expect(activeStaffItem(items, '/admin/accounts')).toBe('/admin/accounts');
    expect(activeStaffItem(items, '/admin/accounts/42')).toBe('/admin/accounts');
    expect(activeStaffItem(items, '/admin/security')).toBeUndefined();
  });
});
