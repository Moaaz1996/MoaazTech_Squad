import type { IconName } from './ui/icons';

/** Every signed-in destination, in the order of the former header (nothing removed). */
export const NAV: readonly {
  href: string;
  key: string;
  icon: IconName;
  testId?: string;
  /** CR-020 C2b (RULE-107): not shown to a member of an organization. */
  adminOnly?: true;
  /** CR-024 (RULE-148): only in an account that chose the Coordinator. */
  needsCoordinator?: true;
}[] = [
  { href: '/', key: 'home', icon: 'home' },
  { href: '/chat', key: 'chat', icon: 'chat' },
  { href: '/coordinator', key: 'coordinator', icon: 'coordinator', needsCoordinator: true },
  { href: '/reports', key: 'reports', icon: 'reports' },
  { href: '/scheduled-tasks', key: 'tracking', icon: 'tracking' },
  { href: '/meetings', key: 'meetings', icon: 'meetings' },
  { href: '/knowledge', key: 'knowledge', icon: 'knowledge', testId: 'nav-knowledge' },
  { href: '/agents', key: 'agents', icon: 'agents' },
  { href: '/usage', key: 'usage', icon: 'usage', adminOnly: true },
  { href: '/trash', key: 'trash', icon: 'trash' },
  { href: '/notifications', key: 'notifications', icon: 'notifications', testId: 'nav-notifications' },
  { href: '/settings', key: 'settings', icon: 'settings' },
  { href: '/settings/ai', key: 'ai', icon: 'ai', adminOnly: true },
];

/** Older addresses that redirect to a menu destination (DEV-110). */
const ALIASES: Record<string, string> = { '/documents': '/knowledge', '/kb': '/knowledge' };

/** The menu item of a path: the longest destination that is the path or a parent of it. */
export function activeHref(pathname: string): string | undefined {
  const path = Object.entries(ALIASES).reduce(
    (p, [from, to]) => (p === from || p.startsWith(`${from}/`) ? to + p.slice(from.length) : p),
    pathname,
  );
  return NAV.map((item) => item.href)
    .filter((href) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0];
}
