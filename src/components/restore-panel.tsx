'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { fullLoad } from './full-load';
import { Button } from './ui/button';

/** CR-020 C7 (US-115; API-145, API-166): one click brings the account or the login back. */
export function RestoreButton({ what }: { what: 'account' | 'login' }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function restore() {
    setBusy(true);
    setError(null);
    const res = await api(locale, what === 'login' ? '/me/restore-login' : '/account/restore', {
      method: 'POST',
    }).catch(() => null);
    if (res?.ok) return fullLoad(`/${locale}`);
    setBusy(false);
    setError(res?.problem.title ?? t('errors.INTERNAL_ERROR'));
  }

  return (
    <>
      <Button className="mt-5" loading={busy} onClick={() => void restore()} data-testid="restore">
        {t(`deletion.${what === 'login' ? 'restoreLogin' : 'restoreAccount'}`)}
      </Button>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </>
  );
}

/** EC-213: an export that was ready before the deletion can still be downloaded. */
export function ReadyExports({ items }: { items: { id: string; label: string }[] }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const [error, setError] = useState<string | null>(null);

  async function download(id: string) {
    setError(null);
    const res = await api<{ downloadUrl: string | null }>(locale, `/privacy/exports/${id}`).catch(() => null);
    if (res?.ok && res.data.downloadUrl) return window.location.assign(res.data.downloadUrl);
    setError(res && !res.ok ? res.problem.title : t('errors.INTERNAL_ERROR'));
  }

  return (
    <>
      <ul className="mt-2 space-y-2">
        {items.map(({ id, label }) => (
          <li key={id}>
            <Button size="sm" variant="secondary" onClick={() => void download(id)}>
              {label}
            </Button>
          </li>
        ))}
      </ul>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </>
  );
}
