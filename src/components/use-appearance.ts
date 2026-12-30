'use client';

import { useLocale } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import type { UiTheme } from '@/lib/theme';

import { api } from './api-client';
import { applyTheme, revealTheme } from './theme';

/** Tells the other appearance controls on the page (profile menu, Settings) that a choice was saved. */
const SAVED_EVENT = 'msq:ui-theme-saved';

/**
 * US-063 / FR-100: the appearance choice shared by the Settings section and the profile menu (FR-101). A choice
 * applies at once on the open page and is saved with API-010; a failed save puts the last saved choice back; a
 * quick second choice wins. When one control saves, the others on the page follow.
 */
export function useAppearance(initial: UiTheme) {
  const locale = useLocale() as Locale;
  const [theme, setTheme] = useState<UiTheme>(initial);
  const saved = useRef<UiTheme>(initial);
  const latest = useRef(0);
  const source = useRef(Symbol('appearance'));
  const [result, setResult] = useState<{ kind: 'error' | 'success'; text?: string } | null>(null);

  useEffect(() => {
    const onSaved = (event: Event) => {
      const { theme: next, source: from } = (event as CustomEvent<{ theme: UiTheme; source: symbol }>).detail;
      if (from === source.current) return;
      latest.current++;
      saved.current = next;
      setTheme(next);
      setResult(null);
    };
    window.addEventListener(SAVED_EVENT, onSaved);
    return () => window.removeEventListener(SAVED_EVENT, onSaved);
  }, []);

  const choose = useCallback(
    async (next: UiTheme) => {
      const request = ++latest.current;
      setTheme(next);
      revealTheme(next);
      setResult(null);
      const res = await api(locale, '/settings', { method: 'PATCH', body: { uiTheme: next } });
      if (request !== latest.current) return;
      if (!res.ok) {
        setTheme(saved.current);
        applyTheme(saved.current);
        setResult({ kind: 'error', text: res.problem.title });
        return;
      }
      saved.current = next;
      setResult({ kind: 'success' });
      window.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: { theme: next, source: source.current } }));
    },
    [locale],
  );

  return { theme, choose, result };
}
