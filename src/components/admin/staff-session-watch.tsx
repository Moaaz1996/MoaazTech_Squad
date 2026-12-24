'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { usePathname } from '@/lib/i18n/navigation';

import { api } from '../api-client';
import { fullLoad } from '../full-load';
import { SESSION_ENDED_EVENT } from '../session-events';
import { Button } from '../ui/button';

const WARNING_MS = 5 * 60 * 1000;

/**
 * CR-020 C3 (ADR-038 §3): the page side of the staff session: at most two hours, or 30 minutes without a request. The
 * server decides; this only leaves the page, so that nothing stays on the screen, and says so five minutes before.
 */
export function StaffSessionWatch({ idleSeconds, expiresAt }: { idleSeconds: number; expiresAt: string }) {
  const t = useTranslations('admin.session');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const [minutes, setMinutes] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const last = useRef(0);
  const ended = useRef(false);

  const end = useCallback(async () => {
    if (ended.current) return;
    ended.current = true;
    await api(locale, '/admin/auth/sign-out', { method: 'POST' }).catch(() => undefined);
    fullLoad(`/${locale}/admin/sign-in?ended=1`);
  }, [locale]);

  useEffect(() => {
    last.current = Date.now(); // opening a page is a request the server counts
  }, [pathname]);

  useEffect(() => {
    const check = () => {
      const left = Math.min(new Date(expiresAt).getTime(), last.current + idleSeconds * 1000) - Date.now();
      setMinutes(left <= WARNING_MS ? Math.max(1, Math.ceil(left / 60_000)) : null);
      if (left <= 0) void end();
    };
    const onEnded = () => void end();
    const timer = window.setInterval(check, 5000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
    };
  }, [end, expiresAt, idleSeconds]);

  async function stay() {
    setBusy(true);
    const res = await api(locale, '/admin/auth/backup-codes'); // any request that counts as activity
    setBusy(false);
    if (!res.ok) return void end();
    last.current = Date.now();
    setMinutes(null);
  }

  if (minutes === null) return null;
  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-warn/40 bg-warn-bg p-3 text-sm text-warn"
    >
      <span>{t('endsSoon', { minutes })}</span>
      <Button variant="secondary" size="sm" loading={busy} onClick={() => void stay()}>
        {t('stay')}
      </Button>
    </div>
  );
}
