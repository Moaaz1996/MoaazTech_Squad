'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { fullLoad } from './full-load';
import { Button } from './ui/button';
import { CARD } from './ui/card';
import { HINT } from './ui/field';

/** CR-021 (US-106, API-136, EC-252): the personal account of a person who has none, for example after an invitation. */
export function NewAccountForm({
  frame = true,
}: {
  /** False inside another card (the page of a login without an account). */
  frame?: boolean;
}) {
  const t = useTranslations('newAccount');
  const locale = useLocale() as Locale;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // A second click or a retry after a lost answer names the same account (Idempotency-Key).
  const [key] = useState(() => crypto.randomUUID());

  async function create() {
    setError(null);
    setBusy(true);
    const res = await api(locale, '/me/accounts', {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: { accountType: 'individual', uiLanguage: locale },
    });
    if (res.ok) return fullLoad(`/${locale}`); // the whole app now shows the new account
    setBusy(false);
    setError(res.problem.title);
  }

  return (
    <div className={frame ? `${CARD} max-w-xl p-4 sm:p-5` : undefined} data-testid="new-account-form">
      <p className={HINT}>{t('intro')}</p>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <Button className="mt-4" loading={busy} onClick={() => void create()}>
        {t('submit')}
      </Button>
    </div>
  );
}
