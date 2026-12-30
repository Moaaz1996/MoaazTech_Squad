'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { UI_THEMES, type UiTheme } from '@/lib/theme';

import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { ThemePicture } from './theme-swatch';
import { CARD, SectionTitle } from './ui/card';
import { Icon } from './ui/icons';
import { Toggle } from './ui/toggle';
import { useAppearance } from './use-appearance';
import { useMotionChoice } from './use-motion-choice';

/**
 * US-063 / FR-100, US-167 / FR-187: the theme on the Settings page (the profile menu offers the same choice, FR-101). Each
 * choice shows a small picture of the app in its real colours, applies at once and is saved with API-010, so every device
 * where the person signs in opens with it. A failed save puts the former choice back. Movement (FR-188) is a choice of the device.
 */
export function AppearanceSetting({ initial }: { initial: UiTheme }) {
  const t = useTranslations('appearance');
  const { theme, choose, result } = useAppearance(initial);
  const [motion, chooseMotion] = useMotionChoice();
  const id = useId();

  return (
    <section aria-labelledby="appearance-title" className={`${CARD} mt-6 p-4 sm:p-5`}>
      <SectionTitle id="appearance-title">{t('title')}</SectionTitle>
      <p className="mt-1 text-sm text-mute">{t('hint')}</p>
      <div
        role="radiogroup"
        aria-label={t('title')}
        className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        {UI_THEMES.map((value) => (
          <label
            key={value}
            className="relative flex cursor-pointer flex-col gap-2 rounded-card border border-line bg-surface p-2 text-sm font-semibold text-mute transition-[border-color,color,translate] duration-200 ease-smooth hover:-translate-y-0.5 hover:border-accent hover:text-ink has-checked:border-accent has-checked:text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
          >
            <input
              {...nonCredentialInputProps}
              type="radio"
              className="peer sr-only"
              name={`theme-${id}`}
              value={value}
              checked={value === theme}
              onChange={() => void choose(value)}
            />
            <ThemePicture theme={value} />
            <span className="px-1 pb-0.5">{t(value)}</span>
            {value === theme ? (
              <span
                aria-hidden="true"
                className="absolute end-1 top-1 grid size-6 animate-popover-in place-items-center rounded-full bg-brand-gradient-strong text-on-brand"
              >
                <Icon name="check" size={14} />
              </span>
            ) : null}
          </label>
        ))}
      </div>
      {result ? (
        <FormMessage kind={result.kind}>{result.kind === 'error' ? result.text : t('saved')}</FormMessage>
      ) : null}
      <Toggle
        id="app-motion"
        className="mt-5 border-t border-line pt-4"
        label={t('motion')}
        hint={t('motionHint')}
        checked={motion === 'on'}
        onChange={(event) => chooseMotion(event.target.checked ? 'on' : 'off')}
      />
    </section>
  );
}
