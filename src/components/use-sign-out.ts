'use client';

import { useRouter } from 'next/navigation';
import { useLocale } from 'next-intl';
import { useCallback } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { rememberAccountName } from './session-events';

/** API-006: ends the session and opens the sign-in page (profile menu, FR-101). */
export function useSignOut() {
  const locale = useLocale() as Locale;
  const router = useRouter();
  return useCallback(async () => {
    await api(locale, '/auth/sign-out', { method: 'POST' });
    rememberAccountName(null);
    router.replace(`/${locale}/sign-in`);
    router.refresh();
  }, [locale, router]);
}
