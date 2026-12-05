import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { themeForRequest } from '@/app/_server/theme';
import { LanguageSwitch } from '@/components/language-switch';
import { SignOutButton } from '@/components/sign-out-button';
import { ThemeSync } from '@/components/theme-sync';
import { Logo } from '@/components/ui/logo';
import { Link } from '@/lib/i18n/navigation';

/** Signed-in shell (US-001): every page in this group needs a live session (RULE-065). */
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
  // US-039: unread count next to the notification centre link.
  const [unread, theme] = await Promise.all([
    container().notifications.unreadCount(user.accountId),
    themeForRequest(),
  ]);

  return (
    <>
      <ThemeSync theme={theme} />
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:start-4 focus:top-4 focus:rounded-md focus:bg-surface focus:px-4 focus:py-2"
      >
        {t('shell.skipToContent')}
      </a>
      <header className="border-b border-slate-200 bg-surface" aria-label={t('shell.headerLabel')}>
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
          <Link href="/" className="rounded-control">
            <Logo size={40} />
          </Link>
          <nav aria-label={t('nav.label')}>
            <ul className="flex flex-wrap items-center gap-4 text-sm font-medium">
              <li>
                <Link href="/" className="hover:underline">
                  {t('nav.home')}
                </Link>
              </li>
              <li>
                <Link href="/chat" className="hover:underline">
                  {t('nav.chat')}
                </Link>
              </li>
              <li>
                <Link href="/coordinator" className="hover:underline">
                  {t('nav.coordinator')}
                </Link>
              </li>
              <li>
                <Link href="/reports" className="hover:underline">
                  {t('nav.reports')}
                </Link>
              </li>
              <li>
                <Link href="/scheduled-tasks" className="hover:underline">
                  {t('nav.tracking')}
                </Link>
              </li>
              <li>
                <Link href="/meetings" className="hover:underline">
                  {t('nav.meetings')}
                </Link>
              </li>
              <li>
                <Link href="/knowledge" className="hover:underline" data-testid="nav-knowledge">
                  {t('nav.knowledge')}
                </Link>
              </li>
              <li>
                <Link href="/agents" className="hover:underline">
                  {t('nav.agents')}
                </Link>
              </li>
              <li>
                <Link href="/usage" className="hover:underline">
                  {t('nav.usage')}
                </Link>
              </li>
              <li>
                <Link href="/trash" className="hover:underline">
                  {t('nav.trash')}
                </Link>
              </li>
              <li>
                <Link href="/notifications" className="hover:underline" data-testid="nav-notifications">
                  {t('nav.notifications')}
                  {unread > 0 ? (
                    <span className="ms-1 rounded-full bg-brand-700 px-2 py-0.5 text-xs text-white">
                      <span aria-hidden="true">{unread > 99 ? '99+' : unread}</span>
                      <span className="sr-only">{t('nav.unread', { count: unread })}</span>
                    </span>
                  ) : null}
                </Link>
              </li>
              <li>
                <Link href="/settings" className="hover:underline">
                  {t('nav.settings')}
                </Link>
              </li>
              <li>
                <Link href="/settings/ai" className="hover:underline">
                  {t('nav.ai')}
                </Link>
              </li>
            </ul>
          </nav>
          <div className="flex items-center gap-3">
            <LanguageSwitch />
            <SignOutButton />
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8">
        {children}
      </main>
      <footer className="mx-auto max-w-5xl px-4 pb-8 text-sm text-mute">{t('shell.footer')}</footer>
    </>
  );
}
