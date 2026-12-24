import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { themeForRequest } from '@/app/_server/theme';
import { ACCOUNT_META_NAME } from '@/components/account-header';
import { AccountBanner } from '@/components/account-banner';
import { AccountRoleProvider } from '@/components/account-role';
import { AppShell } from '@/components/app-shell';
import { NotificationProvider } from '@/components/notification-state';
import { AuthenticatorProvider } from '@/components/authenticator-state';
import { SessionGuard } from '@/components/session-guard';
import { ThemeSync } from '@/components/theme-sync';
import { accountMenuItems, isUsable } from '@/lib/account-menu';
import { isLocale, toLocale } from '@/lib/i18n/config';
import { formatDateTime } from '@/lib/time/zones';
import { parseSidebarState, SIDEBAR_COOKIE } from '@/lib/sidebar';

/**
 * Signed-in shell (US-001): every page in this group needs a live session (RULE-065). CR-011 FR-101: the side menu,
 * folded or not as saved on this device (`msq_sidebar`, read here so the page does not jump), the phone drawer and
 * the profile menu (components/app-shell.tsx).
 */
export default async function AppLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) redirect(`/${locale}/sign-in`);
  const t = await getTranslations();
  // US-039: unread count next to the notification centre link (first value; FR-113 keeps it current).
  // CR-012 (FR-102): the display name for the profile menu only (D-2).
  // CR-017 (RULE-091): the re-authentication forms offer "Use my app" only while the authenticator app is on.
  // CR-020 C2 (US-105): the person's accounts for the menu; the open one names the state banner.
  const [unread, theme, cookieStore, displayName, authenticatorApp, mine, settings, hasCoordinator] =
    await Promise.all([
      container().notifications.unreadCount(user.accountId),
      themeForRequest(),
      cookies(),
      container().auth.displayName(user.userId),
      container().auth.authenticatorAppEnabled(user.userId),
      container().accounts.mine(user.userId, toLocale(locale)),
      container().settings.get(user.accountId),
      container().agents.hasCoordinator(user.accountId),
    ]);
  const accounts = accountMenuItems(mine.accounts, (iso) =>
    formatDateTime(new Date(iso), isLocale(locale) ? locale : 'en', settings.timeZone),
  );
  const open = accounts.find((a) => a.accountId === user.accountId);
  const sidebar = parseSidebarState(cookieStore.get(SIDEBAR_COOKIE)?.value);

  return (
    <>
      {/* CR-020 C1 (EC-184): the account this page was rendered for; api-client sends it as X-Account-Id. */}
      <meta name={ACCOUNT_META_NAME} content={user.accountId} />
      <ThemeSync theme={theme} />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-[70] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
      >
        {t('shell.skipToContent')}
      </a>
      {/* CR-016 (DEF-038): the unread number is client state from here on; `unread` is only its first value. */}
      <NotificationProvider initialUnread={unread} accountId={user.accountId} userId={user.userId}>
        <AccountRoleProvider role={user.role} hasCoordinator={hasCoordinator}>
          <AuthenticatorProvider enabled={authenticatorApp}>
            <AppShell
              initialSidebar={sidebar}
              email={user.email}
              displayName={displayName}
              theme={theme}
              accounts={accounts}
              accountId={user.accountId}
            >
              {open && !isUsable(open.status) ? <AccountBanner status={open.status} /> : null}
              {children}
            </AppShell>
            {/* CR-020 C2 (RULE-065, EC-184): the 30-minute warning and the "another account is open" stop. */}
            <SessionGuard
              idleSeconds={container().env.SESSION_IDLE_MINUTES * 60}
              accountId={user.accountId}
              accountName={open?.name ?? null}
            />
          </AuthenticatorProvider>
        </AccountRoleProvider>
      </NotificationProvider>
    </>
  );
}
