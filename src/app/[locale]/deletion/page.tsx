import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { loginUser, sessionUser } from '@/app/_server/session';
import { ACCOUNT_META_NAME } from '@/components/account-header';
import { AccountChoices, ChooseAccountSignOut } from '@/components/choose-account';
import { ReadyExports, RestoreButton } from '@/components/restore-panel';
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
  return { title: `${t('deletion.pageTitle')} · ${t('app.name')}` };
}

/**
 * CR-020 C7 (US-115; RULE-121, RULE-122; EC-213, EC-216): all that a person sees of an account, or with a login, that is
 * being deleted: the last day, "Restore", an export that was ready before, and the other accounts.
 */
export default async function DeletionPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await loginUser();
  if (!user) redirect(`/${locale}/sign-in`);
  if (user.passwordChangeRequired && !user.loginDeleteAfter) redirect(`/${locale}/change-password`);
  const until = user.loginDeleteAfter ?? user.accountDeleteAfter;
  if (!until) redirect(`/${locale}`);
  const what = user.loginDeleteAfter ? 'login' : 'account';
  const c = container();
  const t = await getTranslations('deletion');
  const { timeZone } = await c.auth.preferences(user.userId);
  const day = (date: Date) => formatDateTime(date, isLocale(locale) ? locale : 'en', timeZone);

  const open = what === 'account' ? await sessionUser() : null;
  const [mine, exports] = open
    ? await Promise.all([
        c.accounts.mine(user.userId, toLocale(locale)),
        c.dataRights.listExports(open.accountId),
      ])
    : [null, []];
  const accounts = mine ? accountMenuItems(mine.accounts, (iso) => day(new Date(iso))) : [];
  const current = accounts.find((a) => a.accountId === user.accountId);
  const others = accounts.filter((a) => a !== current && a.status !== 'deactivated');
  const ready = exports.filter((e) => e.status === 'ready');
  const section = 'mt-6 border-t border-line pt-5';
  return (
    <>
      {open ? <meta name={ACCOUNT_META_NAME} content={open.accountId} /> : null}
      <ThemeSync theme={DEFAULT_UI_THEME} />
      <SignedOutFrame
        title={
          current?.name
            ? t('organizationTitle', { organization: current.name })
            : t(what === 'login' ? 'loginTitle' : 'accountTitle')
        }
        intro={t(what === 'login' ? 'loginText' : 'accountText', { date: day(until) })}
        testId="deletion"
      >
        <RestoreButton what={what} />
        {ready.length > 0 ? (
          <section aria-labelledby="ready-exports" className={section}>
            <h2 id="ready-exports" className="font-semibold">
              {t('exportsTitle')}
            </h2>
            <ReadyExports
              items={ready.map((e) => ({
                id: e.id,
                label: t('download', { date: day(new Date(e.requestedAt)) }),
              }))}
            />
          </section>
        ) : null}
        {others.length > 0 ? (
          <section aria-labelledby="other-accounts" className={section}>
            <h2 id="other-accounts" className="font-semibold">
              {t('othersTitle')}
            </h2>
            <AccountChoices accounts={others} />
          </section>
        ) : null}
        <p className="mt-6 text-center text-sm">
          <ChooseAccountSignOut />
        </p>
      </SignedOutFrame>
    </>
  );
}
