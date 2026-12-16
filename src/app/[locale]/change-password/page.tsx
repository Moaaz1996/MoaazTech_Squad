import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { sessionUser } from '@/app/_server/session';
import { ChangePasswordForm } from '@/components/change-password-form';
import { ForcedChangeSignOut } from '@/components/forced-change-sign-out';
import { LanguageSwitch } from '@/components/language-switch';
import { CARD } from '@/components/ui/card';
import { Logo } from '@/components/ui/logo';

/**
 * CR-017 RULE-096 (US-099, EC-140, TC-358; amended by CR-018, EC-157, TC-371): the only screen of a session opened
 * with a password that does not meet RULE-097, with Sign out. Every page with data sends such a session here (`currentUser`) and the API answers
 * `403 PASSWORD_CHANGE_REQUIRED` to everything but the change steps, GET /me and sign-out. Other sessions use
 * Settings → Security → Change password.
 */
export default async function ForcedChangePasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await sessionUser();
  if (!user) redirect(`/${locale}/sign-in`);
  if (!user.passwordChangeRequired) redirect(`/${locale}/settings#change-password`);
  const t = await getTranslations('changePassword');
  const savePending = await container().auth.passwordSavePending(user.userId);
  return (
    <div className="min-h-dvh bg-[radial-gradient(60rem_30rem_at_50%_-10%,var(--accent-soft),transparent_70%)]">
      <header className="mx-auto flex max-w-md items-center justify-between px-4 pt-6">
        <p>
          <Logo size={44} />
        </p>
        <LanguageSwitch />
      </header>
      <main id="main" className="mx-auto max-w-md px-4 py-8 sm:py-12">
        <div className={`${CARD} animate-card-in p-6 sm:p-8`} data-testid="forced-change">
          <h1 className="font-display text-2xl leading-8 font-bold">{t('forcedTitle')}</h1>
          <ChangePasswordForm forced savePending={savePending} />
        </div>
        <p className="mt-6 text-center text-sm">
          <ForcedChangeSignOut label={t('signOut')} />
        </p>
      </main>
    </div>
  );
}
