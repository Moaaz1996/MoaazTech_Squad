import { staffCan, type StaffPermission, type StaffUser } from '@/modules/staff-auth';

export interface StaffMenuItem {
  key: 'dashboard' | 'accounts' | 'agents' | 'plans' | 'ai' | 'settings';
  href: string;
  icon: 'home' | 'people' | 'agents' | 'file' | 'ai' | 'settings';
}

/**
 * CR-022 (FR-156, RULE-141): the group "Platform" of the portal menu. An item is added when its page is built, so there is no
 * dead link, and shown only to those who may open the page. Hiding is a courtesy: every page and endpoint decides again.
 */
const MENU: readonly (StaffMenuItem & { permission?: StaffPermission })[] = [
  { key: 'dashboard', href: '/admin', icon: 'home' },
  { key: 'accounts', href: '/admin/accounts', icon: 'people', permission: 'accounts.view' },
  { key: 'agents', href: '/admin/agents', icon: 'agents', permission: 'catalogue.manage' },
  { key: 'plans', href: '/admin/plans', icon: 'file' },
  { key: 'ai', href: '/admin/ai-connections', icon: 'ai', permission: 'accounts.view' },
  { key: 'settings', href: '/admin/settings', icon: 'settings' },
];

export function staffMenu(user: StaffUser): StaffMenuItem[] {
  return MENU.filter((item) => !item.permission || staffCan(user, item.permission)).map(
    ({ key, href, icon }) => ({ key, href, icon }),
  );
}
