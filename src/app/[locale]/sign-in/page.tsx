import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { FormMessage } from '@/components/form-message';
import { LanguageSwitch } from '@/components/language-switch';
import { SignInFlow } from '@/components/sign-in-flow';
import { ThemeSync } from '@/components/theme-sync';
import { CARD } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { Logo } from '@/components/ui/logo';
import { DEFAULT_UI_THEME } from '@/lib/theme';
import { Link } from '@/lib/i18n/navigation';

/**
 * US-001: password, then always a one-time code (CR-017 RULE-089). CR-020 C2: a link to the free sign-up while it is
 * open, and the notice after 30 quiet minutes (`?idle=1`, RULE-065). CR-017 B3:
 * "Forgot password?" (RULE-095) and the notice after a password change (`?changed=1`) or reset (`?reset=1`).
 */
export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ changed?: string; reset?: string; idle?: string }>;
}) {
  const { locale } = await params;
  const query = await searchParams;
  setRequestLocale(locale);
  if (await currentUser()) redirect(`/${locale}`);
  const t = await getTranslations();
  const c = container();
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
            {query.changed === '1' || query.reset === '1' ? (
              <FormMessage kind="success">
                {query.reset === '1' ? t('signIn.passwordReset') : t('signIn.passwordChanged')}
              </FormMessage>
            ) : null}
            {query.idle === '1' ? (
              <FormMessage kind="info">
                {t('signIn.signedOutIdle', { minutes: c.env.SESSION_IDLE_MINUTES })}
              </FormMessage>
            ) : null}
            <SignInFlow />
            <p className="mt-4 text-center text-sm">
              <Link href="/forgot-password" className={LINK} data-testid="forgot-link">
                {t('signIn.forgotLink')}
              </Link>
            </p>
          </div>
          <p className="mt-6 text-center text-sm text-mute" data-testid="sign-up-prompt">
            {c.signUp.open
              ? t.rich('signIn.signUpPrompt', {
                  link: (chunks) => (
                    <Link href="/sign-up" className={LINK}>
                      {chunks}
                    </Link>
                  ),
                })
              : t('signIn.signUpClosed')}
          </p>
          <p className="mt-2 flex justify-center gap-4 text-sm">
            <Link href="/terms" className={LINK}>
              {t('signIn.termsLink')}
            </Link>
            <Link href="/privacy" className={LINK}>
              {t('signIn.privacyLink')}
            </Link>
          </p>
        </main>
      </div>
    </>
  );
}
