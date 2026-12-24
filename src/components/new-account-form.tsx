'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';

import { organizationNameProblem } from '@/lib/account-name';
import type { Locale } from '@/lib/i18n/config';

import { AccountTypeFields, type AccountChoice } from './account-type-fields';
import { api } from './api-client';
import { nonCredentialFormProps } from './form-fields';
import { FormMessage } from './form-message';
import { fullLoad } from './full-load';
import { buttonClasses } from './ui/button';
import { CARD } from './ui/card';
import { HINT } from './ui/field';

/** CR-020 C2 (US-106, API-136): creates another account and opens it. */
export function NewAccountForm({
  individualTaken,
  frame = true,
}: {
  individualTaken: boolean;
  /** False inside another card (the page of a login without an account). */
  frame?: boolean;
}) {
  const t = useTranslations('newAccount');
  const locale = useLocale() as Locale;
  const [type, setType] = useState<AccountChoice>(individualTaken ? 'organization' : 'individual');
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A second click or a retry after a lost answer names the same account (Idempotency-Key).
  const [key] = useState(() => crypto.randomUUID());

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = type === 'organization' ? organizationNameProblem(name) : null;
    setNameError(problem ? t('nameInvalid') : null);
    setError(null);
    if (problem) return;
    setBusy(true);
    const res = await api(locale, '/me/accounts', {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: {
        accountType: type,
        ...(type === 'organization' ? { organizationName: name } : {}),
        uiLanguage: locale,
      },
    });
    if (res.ok) return fullLoad(`/${locale}`); // the whole app now shows the new account
    setBusy(false);
    if (res.problem.errors?.some((e) => e.field === 'organizationName'))
      return setNameError(t('nameInvalid'));
    setError(res.problem.title);
  }

  return (
    <div className={frame ? `${CARD} max-w-xl p-4 sm:p-5` : undefined}>
      {frame ? <p className={`mb-4 ${HINT}`}>{t('intro')}</p> : null}
      <form {...nonCredentialFormProps} onSubmit={onSubmit} noValidate data-testid="new-account-form">
        <AccountTypeFields
          type={type}
          onType={setType}
          name={name}
          onName={(value) => {
            setName(value);
            setNameError(null);
          }}
          error={nameError}
          individualTaken={individualTaken}
        />
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <button
          type="submit"
          disabled={busy}
          className={`mt-5 disabled:opacity-60 ${buttonClasses('primary')}`}
        >
          {busy ? t('working') : t('submit')}
        </button>
      </form>
    </div>
  );
}
