import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { requireStaffPage } from '@/app/_server/staff';
import { StaffNav } from '@/components/admin/staff-nav';
import { StaffSessionWatch } from '@/components/admin/staff-session-watch';
import { StaffSignOut } from '@/components/admin/staff-sign-out';
import { LanguageSwitch } from '@/components/language-switch';
import { Chip } from '@/components/ui/chip';
import { Logo } from '@/components/ui/logo';
import { staffSessionBody } from '@/modules/staff-auth';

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
  const t = await getTranslations('admin');
  const { idleTimeoutSeconds, expiresAt } = staffSessionBody(user);
  return (
    <div className="min-h-dvh">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3">
          <div className="flex items-center gap-2">
            <Logo size={32} />
            <Chip tone="accent">{t('badge')}</Chip>
          </div>
          <LanguageSwitch />
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <StaffNav />
            <div className="flex min-w-0 items-center gap-2 text-sm text-mute">
              <bdi dir="ltr" className="truncate" data-testid="staff-email">
                {user.email}
              </bdi>
              <StaffSignOut />
            </div>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
        <StaffSessionWatch idleSeconds={idleTimeoutSeconds} expiresAt={expiresAt} />
        {children}
      </main>
    </div>
  );
}
