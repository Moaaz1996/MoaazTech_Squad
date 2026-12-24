'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { usePathname } from '@/lib/i18n/navigation';
import { idlePhase, needsPing } from '@/lib/session-activity';

import { api } from './api-client';
import { fullLoad } from './full-load';
import {
  ACCOUNT_SWITCHED_EVENT,
  lastActivity,
  MEMBERSHIP_ENDED_EVENT,
  noteActivity,
  rememberAccountName,
  SESSION_ENDED_EVENT,
  watchOpenAccount,
} from './session-events';
import { Button } from './ui/button';
import { Dialog } from './ui/dialog';

/**
 * CR-020 C2 (RULE-065, ADR-038 §2, US-105): the signed-in shell's watch over the session.
 *  - Two minutes before the 30 quiet minutes are over it asks "Still there?"; "Stay signed in" sends one request.
 *    At the end it signs out and opens the sign-in page. The server ends the session by itself in any case.
 *  - Typing and clicking are real work: they reach the server at most every five minutes, so a long text is not lost.
 *  - When another tab opened another account (EC-184) this tab can only be loaded again.
 *  - When the person was removed from the open account (EC-185), the page with the other accounts opens.
 */
export function SessionGuard({
  idleSeconds,
  accountId,
  accountName,
}: {
  idleSeconds: number;
  accountId: string;
  /** Null for the individual account. */
  accountName: string | null;
}) {
  const t = useTranslations('sessionGuard');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const idleMs = idleSeconds * 1000;
  const [warning, setWarning] = useState(false);
  const [switched, setSwitched] = useState(false);
  const [busy, setBusy] = useState(false);
  const ended = useRef(false);
  const pinging = useRef(false);

  const end = useCallback(async () => {
    if (ended.current) return;
    ended.current = true;
    rememberAccountName(null);
    // Ends the server session now; it may already be over, and both are fine.
    await api(locale, '/auth/sign-out', { method: 'POST' }).catch(() => undefined);
    fullLoad(`/${locale}/sign-in?idle=1`);
  }, [locale]);

  // Every page the person opens is a request the server counts.
  useEffect(() => noteActivity(), [pathname]);

  useEffect(() => watchOpenAccount(accountId, setSwitched), [accountId]);

  useEffect(() => rememberAccountName(accountName), [accountName]);

  useEffect(() => {
    const check = () => {
      const phase = idlePhase(lastActivity(), Date.now(), idleMs);
      setWarning(phase === 'warning');
      if (phase === 'ended') void end();
    };
    const timer = window.setInterval(check, 1000);
    // A computer that slept shows the right state as soon as the tab is looked at.
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [idleMs, end]);

  useEffect(() => {
    const onInput = () => {
      const now = Date.now();
      const last = lastActivity();
      if (pinging.current || !needsPing(last, now, idleMs) || idlePhase(last, now, idleMs) !== 'awake')
        return;
      pinging.current = true;
      void api(locale, '/me')
        .catch(() => undefined)
        .finally(() => {
          pinging.current = false;
        });
    };
    const onSwitched = () => setSwitched(true);
    const onEnded = () => void end();
    const onRemoved = () => {
      if (ended.current) return;
      ended.current = true;
      fullLoad(`/${locale}/choose-account`);
    };
    window.addEventListener('keydown', onInput);
    window.addEventListener('pointerdown', onInput);
    window.addEventListener(ACCOUNT_SWITCHED_EVENT, onSwitched);
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    window.addEventListener(MEMBERSHIP_ENDED_EVENT, onRemoved);
    return () => {
      window.removeEventListener('keydown', onInput);
      window.removeEventListener('pointerdown', onInput);
      window.removeEventListener(ACCOUNT_SWITCHED_EVENT, onSwitched);
      window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
      window.removeEventListener(MEMBERSHIP_ENDED_EVENT, onRemoved);
    };
  }, [idleMs, locale, end]);

  async function stay() {
    setBusy(true);
    const res = await api(locale, '/me').catch(() => null);
    setBusy(false);
    if (res?.ok) setWarning(false);
    else if (res?.status === 401) await end();
  }

  const reload = () => fullLoad(`/${locale}`);
  return (
    <>
      <Dialog
        open={warning && !switched}
        onClose={() => void stay()}
        role="alertdialog"
        size="sm"
        title={t('idleTitle')}
        description={t('idleText', { minutes: Math.round(idleSeconds / 60) })}
        testId="idle-warning"
        footer={
          <>
            <Button variant="secondary" onClick={() => void end()}>
              {t('signOut')}
            </Button>
            <Button loading={busy} onClick={() => void stay()} data-testid="idle-stay">
              {t('stay')}
            </Button>
          </>
        }
      />
      <Dialog
        open={switched}
        onClose={reload}
        role="alertdialog"
        size="sm"
        title={t('switchedTitle')}
        description={t('switchedText')}
        testId="account-switched"
        footer={
          <Button onClick={reload} data-testid="account-switched-reload">
            {t('openCurrent')}
          </Button>
        }
      />
    </>
  );
}
