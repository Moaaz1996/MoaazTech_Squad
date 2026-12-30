'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { Link, usePathname } from '@/lib/i18n/navigation';
import type { SidebarState } from '@/lib/sidebar';
import { serializeThemeCookie, type UiTheme } from '@/lib/theme';

import { api } from '../api-client';
import { fullLoad } from '../full-load';
import { AppearanceChoice, LanguageChoice } from '../menu-choices';
import { ShellFrame, useShellMenu } from '../shell-frame';
import { revealTheme } from '../theme';
import { Icon, type IconName } from '../ui/icons';
import { MENU_ITEM, MenuSeparator, PopupMenu, usePopupClose } from '../ui/popup-menu';
import { activeStaffItem } from '@/lib/staff-menu';
import { useSingleRun } from './use-single-run';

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
  icon: IconName;
  group?: 'workspace';
}
export interface StaffIdentity {
  email: string;
  role: 'platform_owner' | 'account_manager' | 'operations';
}

const HOME = '/admin';
/** CR-034 (FR-190): in the bar at the bottom of a phone. */
const QUICK: ReadonlySet<StaffMenuItem['key']> = new Set([
  'dashboard',
  'accounts',
  'agents',
  'plans',
  'chat',
]);

/**
 * CR-022 (US-138, FR-156, RULE-141): the admin portal in the same frame as the user app. Its links are not loaded ahead,
 * because opening some of the pages is written to the audit log.
 */
export function StaffShell({
  initialSidebar,
  items,
  person,
  theme,
  children,
}: {
  initialSidebar: SidebarState;
  items: StaffMenuItem[];
  person: StaffIdentity;
  theme: UiTheme;
  children: ReactNode;
}) {
  const t = useTranslations('admin');
  const pathname = usePathname();
  const links = (group: StaffMenuItem[]) =>
    group.map(({ key, href, icon }) => ({ href, icon, label: t(`nav.${key}`), quick: QUICK.has(key) }));
  return (
    <ShellFrame
      initialSidebar={initialSidebar}
      home={HOME}
      brandNote={t('badge')}
      navLabel={t('nav.label')}
      groups={[
        { title: t('nav.platform'), items: links(items.filter((i) => !i.group)) },
        { title: t('nav.workspace'), items: links(items.filter((i) => i.group)) },
      ].filter((group) => group.items.length > 0)}
      active={activeStaffItem(items, pathname)}
      prefetch={false}
      profile={<StaffMenu person={person} initialTheme={theme} />}
      wide
      bar={!pathname.startsWith('/admin/workspace/chat/')}
    >
      {children}
    </ShellFrame>
  );
}

function StaffMenu({ person, initialTheme }: { person: StaffIdentity; initialTheme: UiTheme }) {
  const t = useTranslations();
  const { collapsed } = useShellMenu();
  const [theme, setTheme] = useState(initialTheme);
  function choose(next: UiTheme) {
    setTheme(next);
    revealTheme(next);
    document.cookie = serializeThemeCookie(next, { secure: window.location.protocol === 'https:' });
  }
  return (
    <PopupMenu
      label={t('profileMenu.label')}
      name={person.email}
      nameDir="ltr"
      buttonNote={t(`admin.roles.${person.role}`)}
      collapsed={collapsed}
      nameTestId="staff-email"
    >
      <StaffMenuItems theme={theme} onChooseTheme={choose} />
    </PopupMenu>
  );
}

function StaffMenuItems({ theme, onChooseTheme }: { theme: UiTheme; onChooseTheme: (t: UiTheme) => void }) {
  const t = useTranslations('admin.nav');
  const locale = useLocale() as Locale;
  const { onNavigate } = useShellMenu();
  const close = usePopupClose();
  const [busy, run] = useSingleRun();
  const leave = () => {
    close(false);
    onNavigate();
  };
  /** API-202. */
  const signOut = () =>
    run(async () => {
      await api(locale, '/admin/auth/sign-out', { method: 'POST' });
      fullLoad(`/${locale}/admin/sign-in`);
    });
  return (
    <>
      <Link
        href="/admin/security"
        prefetch={false}
        role="menuitem"
        tabIndex={-1}
        className={MENU_ITEM}
        onClick={leave}
      >
        <Icon name="security" size={18} className="text-mute" />
        {t('security')}
      </Link>
      <AppearanceChoice theme={theme} onChoose={onChooseTheme} />
      <LanguageChoice onNavigate={leave} />
      <MenuSeparator />
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        aria-busy={busy || undefined}
        className={`${MENU_ITEM} text-err hover:bg-err-bg focus-visible:bg-err-bg`}
        onClick={() => void signOut()}
      >
        <Icon name="signOut" size={18} />
        {t('signOut')}
      </button>
    </>
  );
}
