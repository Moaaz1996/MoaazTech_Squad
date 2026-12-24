'use client';

import { useLocale, useTranslations } from 'next-intl';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { fullLoad } from '../full-load';
import { Button } from '../ui/button';
import { useSingleRun } from './use-single-run';

/** API-202. */
export function StaffSignOut() {
  const t = useTranslations('admin.nav');
  const locale = useLocale() as Locale;
  const [busy, run] = useSingleRun();
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={busy}
      onClick={() =>
        void run(async () => {
          await api(locale, '/admin/auth/sign-out', { method: 'POST' });
          fullLoad(`/${locale}/admin/sign-in`);
        })
      }
    >
      {t('signOut')}
    </Button>
  );
}
