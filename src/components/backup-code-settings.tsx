'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import type { BackupCodeSet } from './backup-codes';
import { FormMessage } from './form-message';
import { ReauthForm, type ReauthGrant } from './reauth-form';
import { Button } from './ui/button';
import { HINT } from './ui/field';

export interface BackupCodesLeft {
  remaining: number;
  total: number;
  lowWarning: boolean;
}

/** US-133 (API-219, API-220): how many backup codes are left, and a new set after password and code. */
export function BackupCodeSettings({
  left,
  onNewSet,
}: {
  left: BackupCodesLeft;
  onNewSet: (set: BackupCodeSet) => void;
}) {
  const t = useTranslations('backupCodes');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function make(grant: ReauthGrant) {
    const res = await api<BackupCodeSet>(locale, '/auth/mfa/backup-codes', {
      method: 'POST',
      headers: { 'X-Reauth-Token': grant.token },
    });
    setConfirming(false);
    if (!res.ok) {
      setError(res.problem.title);
      return router.refresh();
    }
    onNewSet(res.data);
  }

  return (
    <div className="mt-5 border-t border-line pt-4" data-testid="backup-codes-left">
      <h3 className="font-semibold">{t('settingsTitle')}</h3>
      <p className={HINT}>{t('settingsHelp')}</p>
      <p className="mt-2 text-sm font-medium">
        {t('left', { remaining: left.remaining, total: left.total })}
      </p>
      {left.lowWarning ? (
        <FormMessage kind="error">{t(left.remaining === 0 ? 'none' : 'low')}</FormMessage>
      ) : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {confirming ? (
        <ReauthForm
          labels={{
            title: t('confirmTitle'),
            help: t('confirmHelp'),
            password: t('password'),
            submit: t('create'),
            cancel: t('cancel'),
          }}
          onGranted={make}
          onCancel={() => setConfirming(false)}
          testId="backup-codes-reauth"
        />
      ) : (
        <Button
          variant="secondary"
          size="sm"
          className="mt-3"
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
        >
          {t('create')}
        </Button>
      )}
    </div>
  );
}
