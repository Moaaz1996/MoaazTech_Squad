import {
  staffCan,
  type PlatformOwnerAction,
  type StaffPermission,
  type StaffUser,
} from '@/modules/staff-auth';

export interface StaffMenuItem {
  key:
    | 'dashboard'
    | 'accounts'
    | 'agents'
    | 'plans'
    | 'ai'
    | 'searches'
    | 'errors'
    | 'staff'
    | 'audit'
    | 'settings'
    | 'chat'
    | 'knowledge'
    | 'coordinator'
    | 'notifications';
  href: string;
  icon:
    | 'home'
    | 'people'
    | 'agents'
    | 'file'
    | 'ai'
    | 'search'
    | 'alert'
    | 'security'
    | 'clock'
    | 'settings'
    | 'chat'
    | 'knowledge'
    | 'coordinator'
    | 'notifications';
  /** CR-028 (FR-178): "My workspace" of the platform owner; the others are the group "Platform". */
  group?: 'workspace';
}

/**
 * CR-022 (FR-156, RULE-141): the group "Platform" of the portal menu. An item is added when its page is built, so there is no
 * dead link, and shown only to those who may open the page. Hiding is a courtesy: every page and endpoint decides again.
 */
const MENU: readonly (StaffMenuItem & {
  permission?: StaffPermission;
  platformOwnerAction?: PlatformOwnerAction;
})[] = [
  { key: 'dashboard', href: '/admin', icon: 'home' },
  { key: 'accounts', href: '/admin/accounts', icon: 'people', permission: 'accounts.view' },
  { key: 'agents', href: '/admin/agents', icon: 'agents', permission: 'catalogue.manage' },
  { key: 'plans', href: '/admin/plans', icon: 'file' },
  { key: 'ai', href: '/admin/ai-connections', icon: 'ai', permission: 'accounts.view' },
  { key: 'searches', href: '/admin/search-usage', icon: 'search', permission: 'usage.view' },
  { key: 'errors', href: '/admin/error-logs', icon: 'alert', permission: 'errors.view' },
  { key: 'staff', href: '/admin/staff', icon: 'security', platformOwnerAction: 'staff.manage' },
  { key: 'audit', href: '/admin/audit-log', icon: 'clock', platformOwnerAction: 'audit.view' },
  { key: 'settings', href: '/admin/settings', icon: 'settings' },
  ...(
    [
      { key: 'chat', href: '/admin/workspace/chat', icon: 'chat' },
      { key: 'knowledge', href: '/admin/workspace/knowledge', icon: 'knowledge' },
      { key: 'coordinator', href: '/admin/workspace/coordinator', icon: 'coordinator' },
      { key: 'notifications', href: '/admin/workspace/notifications', icon: 'notifications' },
    ] as const
  ).map((item) => ({ ...item, group: 'workspace' as const, platformOwnerAction: 'workspace.open' as const })),
];

export function staffMenu(user: StaffUser): StaffMenuItem[] {
  return MENU.filter(
    (item) =>
      (!item.permission || staffCan(user, item.permission)) &&
      (!item.platformOwnerAction || user.isPlatformOwner),
  ).map(({ key, href, icon, group }) => ({ key, href, icon, ...(group ? { group } : {}) }));
}
