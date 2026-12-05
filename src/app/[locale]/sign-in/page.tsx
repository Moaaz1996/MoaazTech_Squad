import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { currentUser } from '@/app/_server/session';
import { LanguageSwitch } from '@/components/language-switch';
import { SignInFlow } from '@/components/sign-in-flow';
import { ThemeSync } from '@/components/theme-sync';
import { CARD } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { Logo } from '@/components/ui/logo';
import { DEFAULT_UI_THEME } from '@/lib/theme';
import { Link } from '@/lib/i18n/navigation';

/** US-001: password, then TOTP (or first-time enrolment). There is no sign-up page (RULE-065). */
export default async function SignInPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await currentUser()) redirect(`/${locale}`);
  const t = await getTranslations();
  return (
    <>
      {/* CR-011 D-3: signed-out pages follow the device (also after signing out without a reload). */}
      <ThemeSync theme={DEFAULT_UI_THEME} />
      <div className="min-h-dvh bg-[radial-gradient(60rem_30rem_at_50%_-10%,var(--accent-soft),transparent_70%)]">
        <header className="mx-auto flex max-w-md items-center justify-between px-4 pt-6">
          <p>
            <Logo size={44} />
          </p>
          <LanguageSwitch />
        </header>
        <main id="main" className="mx-auto max-w-md px-4 py-8 sm:py-12">
          <div className={`${CARD} animate-card-in p-6 sm:p-8`}>
            <h1 className="font-display text-2xl leading-8 font-bold">{t('signIn.title')}</h1>
            <p className="mt-1 text-sm text-mute">{t('app.tagline')}</p>
            <SignInFlow />
          </div>
          <p className="mt-6 text-center text-sm text-mute">{t('signIn.noSignUp')}</p>
          <p className="mt-2 text-center text-sm">
            <Link href="/privacy" className={LINK}>
              {t('signIn.privacyLink')}
            </Link>
          </p>
        </main>
      </div>
    </>
  );
}
