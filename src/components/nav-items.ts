import type { IconName } from './ui/icons';

/** The signed-in destinations of the menu. CR-034 (FR-189): pages that belong together share one entry and are its tabs. */
export const NAV: readonly {
  href: string;
  key: string;
  icon: IconName;
  testId?: string;
  /** CR-024 (RULE-148): only in an account that chose the Coordinator. */
  needsCoordinator?: true;
  /** Also in the bar at the bottom of a phone (FR-190). */
  quick?: true;
}[] = [
  { href: '/', key: 'home', icon: 'home', quick: true },
  { href: '/chat', key: 'chat', icon: 'chat', quick: true },
  { href: '/my-day', key: 'myDay', icon: 'calendar', needsCoordinator: true, quick: true },
  { href: '/meetings', key: 'meetings', icon: 'meetings' },
  { href: '/reports', key: 'reports', icon: 'reports' },
  { href: '/knowledge', key: 'knowledge', icon: 'knowledge', testId: 'nav-knowledge', quick: true },
  { href: '/agents', key: 'agents', icon: 'agents' },
  {
    href: '/notifications',
    key: 'notifications',
    icon: 'notifications',
    testId: 'nav-notifications',
    quick: true,
  },
  { href: '/settings', key: 'settings', icon: 'settings' },
];

export interface SectionTab {
  href: string;
  key: string;
  /** CR-020 C2b (RULE-107): not shown to a member of an organization. */
  adminOnly?: true;
  organizationOnly?: true;
}
export const SETTINGS_TABS: readonly SectionTab[] = [
  { href: '/settings', key: 'general' },
  { href: '/settings/ai', key: 'ai', adminOnly: true },
  { href: '/settings/members', key: 'members', organizationOnly: true },
  { href: '/settings/apps', key: 'apps' },
  { href: '/settings/plan', key: 'plan', adminOnly: true },
  { href: '/usage', key: 'usage', adminOnly: true },
  { href: '/settings/activity', key: 'security', adminOnly: true },
  { href: '/settings/privacy', key: 'privacy' },
  { href: '/trash', key: 'trash' },
];
export const REPORT_TABS: readonly SectionTab[] = [
  { href: '/reports', key: 'daily' },
  { href: '/scheduled-tasks', key: 'tracking' },
  { href: '/reports/settings', key: 'settings' },
];

/** Older addresses that redirect to a menu destination (DEV-110). */
const ALIASES: Record<string, string> = { '/documents': '/knowledge', '/kb': '/knowledge' };

/** The longest of the addresses that is the path or a parent of it. */
function longest(hrefs: string[], pathname: string): string | undefined {
  const path = Object.entries(ALIASES).reduce(
    (p, [from, to]) => (p === from || p.startsWith(`${from}/`) ? to + p.slice(from.length) : p),
    pathname,
  );
  return hrefs
    .filter((href) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`)))
    .sort((a, b) => b.length - a.length)[0];
}

/** The menu item of a path; a page that is a tab belongs to the entry that holds the tabs. */
export function activeHref(pathname: string): string | undefined {
  if (longest(hrefsOf(SETTINGS_TABS), pathname)) return '/settings';
  if (longest(hrefsOf(REPORT_TABS), pathname)) return '/reports';
  return longest(hrefsOf(NAV), pathname);
}
const hrefsOf = (items: readonly { href: string }[]) => items.map((item) => item.href);

/** The tabs above a page, as this person may see them; nothing on a page without tabs. */
export function sectionTabs(
  pathname: string,
  { isAdmin, organization }: { isAdmin: boolean; organization: boolean },
): { tabs: readonly SectionTab[]; shown: readonly SectionTab[]; active: string } | null {
  for (const tabs of [SETTINGS_TABS, REPORT_TABS]) {
    const active = longest(hrefsOf(tabs), pathname);
    if (!active) continue;
    const shown = tabs.filter(
      (tab) => (isAdmin || !tab.adminOnly) && (organization || !tab.organizationOnly),
    );
    return { tabs, shown, active };
  }
  return null;
}
