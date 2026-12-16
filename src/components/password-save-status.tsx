'use client';

import { useLocale } from 'next-intl';
import { useEffect, useRef } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';

/** API-124 / API-128 `202 PasswordSavePending` (CR-018 RULE-099): never holds the password. */
export interface PasswordSavePending {
  result: 'pending';
  saveToken: string;
  checkAgainAfterSeconds: number;
}

export type PasswordSaveOutcome = 'saved' | 'not_saved' | 'unknown';

/**
 * CR-018 RULE-099 (US-102): while a save is pending, the open page asks API-129 every `checkAgainAfterSeconds`
 * (10 s, P) and reports the first final answer once: `saved`, `not_saved`, or `unknown` when the token is no longer
 * known (`404`: more than 10 minutes after the result, e.g. a tab that slept). Network errors are ignored (the next
 * tick asks again). Stops when the component unmounts or the token changes.
 */
export function usePasswordSaveStatus(
  pending: PasswordSavePending | null,
  onResult: (outcome: PasswordSaveOutcome) => void,
): void {
  const locale = useLocale() as Locale;
  const report = useRef(onResult);
  useEffect(() => {
    report.current = onResult;
  });
  useEffect(() => {
    if (!pending) return;
    let stopped = false;
    let inFlight = false;
    const tick = async () => {
      if (stopped || inFlight) return;
      inFlight = true;
      try {
        const res = await api<{ result: 'pending' | 'saved' | 'not_saved' }>(
          locale,
          '/auth/password/save-status',
          { method: 'POST', body: { saveToken: pending.saveToken } },
        );
        if (stopped) return;
        if (res.ok && res.data.result !== 'pending') {
          stopped = true;
          report.current(res.data.result);
        } else if (!res.ok && res.status === 404) {
          stopped = true;
          report.current('unknown');
        }
      } catch {
        // offline for a moment: the next tick asks again
      } finally {
        inFlight = false;
      }
    };
    const timer = setInterval(() => void tick(), Math.max(1, pending.checkAgainAfterSeconds) * 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [pending, locale]);
}
