'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { UI_THEMES, type UiTheme } from '@/lib/theme';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { applyTheme } from './theme';
import { SegmentedControl } from './ui/segmented-control';

/**
 * US-063 / FR-100: Light, Dark or Auto. The choice applies at once on this page and is saved with API-010, so
 * every device where the owner signs in opens with it. A failed save puts the previous choice back.
 */
export function AppearanceSetting({ initial }: { initial: UiTheme }) {
  const t = useTranslations('appearance');
  const locale = useLocale() as Locale;
  const [theme, setTheme] = useState<UiTheme>(initial);
  // The last saved choice and the latest request: a quick second choice wins, an older answer is ignored.
  const saved = useRef<UiTheme>(initial);
  const latest = useRef(0);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  async function choose(next: UiTheme) {
    const request = ++latest.current;
    setTheme(next);
    applyTheme(next);
    setMessage(null);
    const res = await api(locale, '/settings', { method: 'PATCH', body: { uiTheme: next } });
    if (request !== latest.current) return;
    if (!res.ok) {
      setTheme(saved.current);
      applyTheme(saved.current);
      return setMessage({ kind: 'error', text: res.problem.title });
    }
    saved.current = next;
    setMessage({ kind: 'success', text: t('saved') });
  }

  return (
    <section aria-labelledby="appearance-title" className="mt-10">
      <h2 id="appearance-title" className="text-xl font-bold">
        {t('title')}
      </h2>
      <p className="mt-1 text-sm text-mute">{t('hint')}</p>
      <div className="mt-3">
        <SegmentedControl
          name="uiTheme"
          label={t('title')}
          value={theme}
          onChange={choose}
          options={UI_THEMES.map((value) => ({ value, label: t(value) }))}
        />
      </div>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </section>
  );
}
