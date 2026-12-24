import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { LanguageSwitch } from '@/components/language-switch';
import { SignUpFlow } from '@/components/sign-up-flow';
import { ThemeSync } from '@/components/theme-sync';
import { CARD } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { Logo } from '@/components/ui/logo';
import { Link } from '@/lib/i18n/navigation';
import { DEFAULT_UI_THEME } from '@/lib/theme';
import { SIGN_UP_ACTION } from '@/modules/auth';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('signUp.title')} · ${t('app.name')}` };
}

/**
 * CR-020 C2 (US-103, FR-119, ADR-039 §1): the free sign-up. Open only while the bot check is configured; otherwise
 * the page says so. A signed-in visitor goes to the app ("Create another account" is in the account menu).
 */
export default async function SignUpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await currentUser()) redirect(`/${locale}`);
  const t = await getTranslations('signUp');
  const c = container();
  const siteKey = c.signUp.open ? c.env.TURNSTILE_SITE_KEY : undefined;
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
            <h1 className="font-display text-2xl leading-8 font-bold">
              {siteKey ? t('title') : t('closedTitle')}
            </h1>
            <p className="mt-1 text-sm text-mute">{siteKey ? t('intro') : t('closedText')}</p>
            {siteKey ? <SignUpFlow siteKey={siteKey} action={SIGN_UP_ACTION} /> : null}
          </div>
          <p className="mt-6 text-center text-sm text-mute">
            {t.rich('haveAccount', {
              link: (chunks) => (
                <Link href="/sign-in" className={LINK}>
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </main>
      </div>
    </>
  );
}
