'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';

/** API-006 */
export function SignOutButton() {
  const t = useTranslations('nav');
  const locale = useLocale() as Locale;
  const router = useRouter();
  return (
    <button
      type="button"
      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100"
      onClick={async () => {
        await api(locale, '/auth/sign-out', { method: 'POST' });
        router.replace(`/${locale}/sign-in`);
        router.refresh();
      }}
    >
      {t('signOut')}
    </button>
  );
}
