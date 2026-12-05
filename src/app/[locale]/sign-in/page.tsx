import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { currentUser } from '@/app/_server/session';
import { LanguageSwitch } from '@/components/language-switch';
import { SignInFlow } from '@/components/sign-in-flow';
import { ThemeSync } from '@/components/theme-sync';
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
      <header className="mx-auto flex max-w-md items-center justify-between px-4 pt-6">
        <p>
          <Logo size={44} />
        </p>
        <LanguageSwitch />
      </header>
      <main id="main" className="mx-auto max-w-md px-4 py-10">
        <h1 className="text-2xl font-bold">{t('signIn.title')}</h1>
        <SignInFlow />
        <p className="mt-8 text-sm text-slate-600">{t('signIn.noSignUp')}</p>
        <p className="mt-2 text-sm">
          <Link href="/privacy" className="text-accent underline">
            {t('signIn.privacyLink')}
          </Link>
        </p>
      </main>
    </>
  );
}
