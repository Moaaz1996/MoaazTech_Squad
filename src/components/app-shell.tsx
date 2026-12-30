'use client';

import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';

import type { AccountMenuItem } from '@/lib/account-menu';
import { usePathname } from '@/lib/i18n/navigation';
import type { SidebarState } from '@/lib/sidebar';
import type { UiTheme } from '@/lib/theme';

import { useHasCoordinator } from './account-role';
import { activeHref, NAV } from './nav-items';
import { useNotificationState } from './notification-state';
import { ProfileMenu } from './profile-menu';
import { SectionTabs } from './section-tabs';
import { ShellFrame } from './shell-frame';

/** CR-011 FR-101 / US-064: the signed-in user app in the shared frame, with its menu and the profile menu at the bottom. */
export function AppShell({
  initialSidebar,
  email,
  displayName = null,
  theme,
  accounts,
  accountId,
  children,
}: {
  initialSidebar: SidebarState;
  email: string;
  /** CR-012 (FR-102): the owner's display name, shown instead of the e-mail when set. */
  displayName?: string | null;
  theme: UiTheme;
  /** CR-020 C2 (US-105): the person's accounts and the open one, for the profile menu. */
  accounts: AccountMenuItem[];
  accountId: string;
  children: ReactNode;
}) {
  const t = useTranslations();
  const { unread } = useNotificationState(); // FR-113: follows the notification centre and live events
  const hasCoordinator = useHasCoordinator();
  const pathname = usePathname();
  const active = activeHref(pathname);
  const open = accounts.find((account) => account.accountId === accountId);
  const items = NAV.filter((item) => hasCoordinator || !item.needsCoordinator).map((item) => {
    const { href, key, icon, testId, quick } = item;
    return {
      href,
      label: t(`nav.${key}`),
      icon,
      testId,
      quick,
      ...(key === 'notifications' && unread > 0
        ? { badge: { text: unread > 99 ? '99+' : String(unread), label: t('nav.unread', { count: unread }) } }
        : {}),
    };
  });
  return (
    <ShellFrame
      initialSidebar={initialSidebar}
      home="/"
      navLabel={t('nav.label')}
      groups={[{ items }]}
      active={active}
      profile={
        <ProfileMenu
          email={email}
          displayName={displayName}
          theme={theme}
          accounts={accounts}
          accountId={accountId}
        />
      }
      footer={t('shell.footer')}
      bar={!pathname.startsWith('/chat/')}
      sections={<SectionTabs pathname={pathname} organization={Boolean(open?.name)} />}
    >
      {children}
    </ShellFrame>
  );
}
