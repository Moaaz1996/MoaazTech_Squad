'use client';

import { useTranslations } from 'next-intl';

import { UI_THEMES, type UiTheme } from '@/lib/theme';

import { FormMessage } from './form-message';
import { SegmentedControl } from './ui/segmented-control';
import { useAppearance } from './use-appearance';

/**
 * US-063 / FR-100: Light, Dark or Auto on the Settings page (the profile menu offers the same choice, FR-101).
 * The choice applies at once on this page and is saved with API-010, so every device where the owner signs in
 * opens with it. A failed save puts the previous choice back.
 */
export function AppearanceSetting({ initial }: { initial: UiTheme }) {
  const t = useTranslations('appearance');
  const { theme, choose, result } = useAppearance(initial);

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
      {result ? (
        <FormMessage kind={result.kind}>{result.kind === 'error' ? result.text : t('saved')}</FormMessage>
      ) : null}
    </section>
  );
}
