import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { sessionUser } from '@/app/_server/session';
import { ForgotPasswordFlow } from '@/components/forgot-password-flow';
import { LanguageSwitch } from '@/components/language-switch';
import { ThemeSync } from '@/components/theme-sync';
import { CARD } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { Logo } from '@/components/ui/logo';
import { Link } from '@/lib/i18n/navigation';
import { DEFAULT_UI_THEME } from '@/lib/theme';

/**
 * CR-017 forgot password (US-100, UC-027, FR-116, RULE-095), linked from the sign-in page. Public; a signed-in
 * visitor goes to the app (the change-password form is in Settings → Security).
 */
export default async function ForgotPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await sessionUser()) redirect(`/${locale}`);
  const t = await getTranslations();
  return (
    <>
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
            <h1 className="font-display text-2xl leading-8 font-bold">{t('forgotPassword.title')}</h1>
            <ForgotPasswordFlow />
          </div>
          <p className="mt-6 text-center text-sm">
            <Link href="/sign-in" className={LINK}>
              {t('forgotPassword.backToSignIn')}
            </Link>
          </p>
        </main>
      </div>
    </>
  );
}
