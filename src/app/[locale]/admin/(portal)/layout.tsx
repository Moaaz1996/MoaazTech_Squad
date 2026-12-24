import { cookies } from 'next/headers';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { requireStaffPage } from '@/app/_server/staff';
import { staffMenu } from '@/app/_server/staff-menu';
import { themeForRequest } from '@/app/_server/theme';
import { StaffSessionWatch } from '@/components/admin/staff-session-watch';
import { StaffShell } from '@/components/admin/staff-shell';
import { parseSidebarState, SIDEBAR_COOKIE } from '@/lib/sidebar';
import { staffSessionBody } from '@/modules/staff-auth';

/** CR-020 C3, CR-022 (FR-156): the signed-in portal, in the same frame as the user app. */
export default async function PortalLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const [t, theme, cookieStore] = await Promise.all([getTranslations(), themeForRequest(), cookies()]);
  const { idleTimeoutSeconds, expiresAt } = staffSessionBody(user);
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:z-[70] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
      >
        {t('shell.skipToContent')}
      </a>
      <StaffShell
        initialSidebar={parseSidebarState(cookieStore.get(SIDEBAR_COOKIE)?.value)}
        items={staffMenu(user)}
        person={{ email: user.email, role: user.role }}
        theme={theme}
      >
        <StaffSessionWatch idleSeconds={idleTimeoutSeconds} expiresAt={expiresAt} />
        {children}
      </StaffShell>
    </>
  );
}
