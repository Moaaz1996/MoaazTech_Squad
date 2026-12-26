import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { loginUser } from '@/app/_server/session';
import { AccountChoices, ChooseAccountSignOut, EndedAccount } from '@/components/choose-account';
import { DeletePanel } from '@/components/delete-panel';
import { NewAccountForm } from '@/components/new-account-form';
import { SignedOutFrame } from '@/components/signed-out-frame';
import { ThemeSync } from '@/components/theme-sync';
import { accountMenuItems } from '@/lib/account-menu';
import { isLocale, toLocale } from '@/lib/i18n/config';
import { DEFAULT_UI_THEME } from '@/lib/theme';
import { formatDateTime } from '@/lib/time/zones';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t('chooseAccount.title')} · ${t('app.name')}` };
}

/**
 * CR-020 C2b (RULE-105, RULE-109; EC-185, TC-399, TC-400): a signed-in person without an open account: removed from it, or
 * their only invitation ended before the sign-up was finished. No account data is read here.
 */
export default async function ChooseAccountPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await loginUser();
  if (!user) redirect(`/${locale}/sign-in`);
  if (user.passwordChangeRequired) redirect(`/${locale}/change-password`);
  if (user.loginDeleteAfter) redirect(`/${locale}/deletion`);
  if (user.accountId) redirect(`/${locale}`);
  const t = await getTranslations('chooseAccount');
  const c = container();
  const [mine, preferences] = await Promise.all([
    c.accounts.mine(user.userId, toLocale(locale)),
    c.auth.preferences(user.userId),
  ]);
  const day = (iso: string) =>
    formatDateTime(new Date(iso), isLocale(locale) ? locale : 'en', preferences.timeZone);
  const accounts = accountMenuItems(mine.accounts, day);
  const section = 'mt-6 border-t border-line pt-5';
  return (
    <>
      <ThemeSync theme={DEFAULT_UI_THEME} />
      <SignedOutFrame
        title={accounts.length > 0 ? t('title') : t('noneTitle')}
        intro={accounts.length > 0 ? undefined : t('noneText')}
        testId="choose-account"
      >
        <EndedAccount />
        {accounts.length > 0 ? (
          <section aria-labelledby="your-accounts" className="mt-5">
            <h2 id="your-accounts" className="font-semibold">
              {t('accountsTitle')}
            </h2>
            <AccountChoices accounts={accounts} />
          </section>
        ) : null}
        {mine.pendingInvitations.length > 0 ? (
          <section aria-labelledby="your-invitations" className={section}>
            <h2 id="your-invitations" className="font-semibold">
              {t('invitationsTitle')}
            </h2>
            <ul className="mt-2 space-y-2" data-testid="pending-invitations">
              {mine.pendingInvitations.map((i) => (
                <li key={i.invitationId} className="rounded-control border border-line p-3">
                  <bdi dir="auto" className="block font-semibold break-words">
                    {i.organizationName}
                  </bdi>
                  <span className="text-xs text-mute">
                    {t('invitationRole', { role: i.role, date: day(i.expiresAt) })}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-sm text-mute">{t('invitationHint')}</p>
          </section>
        ) : null}
        {mine.accounts.some((a) => a.type === 'individual') ? null : (
          <section aria-labelledby="create-account" className={section}>
            <h2 id="create-account" className="mb-3 font-semibold">
              {t('createTitle')}
            </h2>
            <NewAccountForm frame={false} />
          </section>
        )}
        <DeletePanel what="login" timeZone={preferences.timeZone} />
        <p className="mt-6 text-center text-sm">
          <ChooseAccountSignOut />
        </p>
      </SignedOutFrame>
    </>
  );
}
