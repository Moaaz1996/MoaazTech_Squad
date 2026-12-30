'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { FormMessage } from '../form-message';
import { CARD, SectionTitle } from '../ui/card';
import { HINT } from '../ui/field';
import { Toggle } from '../ui/toggle';
import { useSingleRun } from './use-single-run';

/** The same names as `APP_NAMES` in the staff module. */
const APPS = [
  'microsoft_files',
  'microsoft_calendar',
  'microsoft_mail',
  'google_files',
  'google_calendar',
] as const;
type App = (typeof APPS)[number];

/** RULE-155: an app opens for customers only when its provider has approved the platform. Saved at once. */
export function AppSwitches({
  initial,
  registered,
  accounts,
  canChange,
}: {
  initial: string[];
  registered: Record<App, boolean>;
  accounts: Partial<Record<string, number>>;
  canChange: boolean;
}) {
  const t = useTranslations('admin.settings');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [open, setOpen] = useState(initial);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();

  function change(app: App, on: boolean) {
    const openApps = on ? [...open, app] : open.filter((x) => x !== app);
    void run(async () => {
      setMessage(null);
      const res = await api(locale, '/admin/settings', { method: 'PATCH', body: { openApps } });
      if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
      setOpen(openApps);
      setMessage({ kind: 'success', text: t(on ? 'appOn' : 'appOff') });
      router.refresh();
    });
  }
  return (
    <section
      className={`${CARD} max-w-2xl p-4 sm:p-5`}
      aria-labelledby={`${id}-title`}
      data-testid="app-switches"
    >
      <SectionTitle id={`${id}-title`}>{t('appsTitle')}</SectionTitle>
      <p className={HINT}>{t('appsHelp')}</p>
      {APPS.map((app) => (
        <Toggle
          key={app}
          id={`${id}-${app}`}
          className="mt-5"
          label={t(`app_${app}`)}
          hint={registered[app] ? t('appAccounts', { count: accounts[app] ?? 0 }) : t('appMissing')}
          checked={open.includes(app)}
          disabled={!canChange || busy || (!registered[app] && !open.includes(app))}
          onChange={(e) => change(app, e.target.checked)}
        />
      ))}
      {canChange ? null : <p className={HINT}>{t('ownerOnly')}</p>}
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </section>
  );
}
