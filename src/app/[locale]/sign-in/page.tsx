import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { currentUser } from '@/app/_server/session';
import { LanguageSwitch } from '@/components/language-switch';
import { SignInFlow } from '@/components/sign-in-flow';
import { Link } from '@/lib/i18n/navigation';

/** US-001: password, then TOTP (or first-time enrolment). There is no sign-up page (RULE-065). */
export default async function SignInPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await currentUser()) redirect(`/${locale}`);
  const t = await getTranslations();
  return (
    <>
      <header className="mx-auto flex max-w-md items-center justify-between px-4 pt-6">
        <p className="text-lg font-bold text-brand-700">{t('app.name')}</p>
        <LanguageSwitch />
      </header>
      <main id="main" className="mx-auto max-w-md px-4 py-10">
        <h1 className="text-2xl font-bold">{t('signIn.title')}</h1>
        <SignInFlow />
        <p className="mt-8 text-sm text-slate-600">{t('signIn.noSignUp')}</p>
        <p className="mt-2 text-sm">
          <Link href="/privacy" className="text-brand-700 underline">
            {t('signIn.privacyLink')}
          </Link>
        </p>
      </main>
    </>
  );
}
