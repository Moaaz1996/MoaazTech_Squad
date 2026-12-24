'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, useSyncExternalStore } from 'react';

import type { AccountMenuItem } from '@/lib/account-menu';
import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { fullLoad } from './full-load';
import { rememberedAccountName } from './session-events';
import { Button } from './ui/button';
import { LINK } from './ui/field';
import { useSignOut } from './use-sign-out';

const never = () => () => undefined;

/** CR-020 C2b (EC-185, TC-399): which account this tab showed before the person lost it. */
export function EndedAccount() {
  const t = useTranslations('chooseAccount');
  const name = useSyncExternalStore(never, rememberedAccountName, () => null);
  return name ? <FormMessage kind="info">{t('ended', { account: name })}</FormMessage> : null;
}

/** The person's accounts, each with a button that opens it (API-137). */
export function AccountChoices({ accounts }: { accounts: AccountMenuItem[] }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function open(accountId: string) {
    setOpening(accountId);
    setError(null);
    const res = await api(locale, '/me/active-account', { method: 'POST', body: { accountId } }).catch(
      () => null,
    );
    if (res?.ok) return fullLoad(`/${locale}`);
    setOpening(null);
    setError(res?.problem.title ?? t('errors.INTERNAL_ERROR'));
  }

  return (
    <>
      <ul className="mt-2 space-y-2" data-testid="account-choices">
        {accounts.map((account) => {
          const name = account.name ?? t('accounts.individual');
          return (
            <li
              key={account.accountId}
              className="flex items-center justify-between gap-3 rounded-control border border-line p-3"
            >
              <span className="min-w-0">
                <bdi dir="auto" className="block truncate font-semibold">
                  {name}
                </bdi>
                <span className="block text-xs text-mute">
                  {[
                    t(`accounts.role.${account.role}`),
                    account.status === 'active' ? null : t(`accounts.state.${account.status}`),
                    account.created ? t('accounts.createdOn', { date: account.created }) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Button
                size="sm"
                loading={opening === account.accountId}
                disabled={opening !== null}
                onClick={() => void open(account.accountId)}
              >
                {t('chooseAccount.open')}
                <span className="sr-only"> {name}</span>
              </Button>
            </li>
          );
        })}
      </ul>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </>
  );
}

export function ChooseAccountSignOut() {
  const t = useTranslations('chooseAccount');
  const signOut = useSignOut();
  return (
    <button type="button" className={LINK} onClick={() => void signOut()} data-testid="choose-sign-out">
      {t('signOut')}
    </button>
  );
}
