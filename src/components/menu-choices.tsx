'use client';

import { useLocale, useTranslations } from 'next-intl';
import type { MouseEvent } from 'react';

import { LOCALES, type Locale } from '@/lib/i18n/config';
import { Link, usePathname, useRouter } from '@/lib/i18n/navigation';
import { UI_THEMES, type UiTheme } from '@/lib/theme';

import { ThemeDot } from './theme-swatch';
import { MenuSegmented, menuSegmentClasses } from './ui/segmented-control';
import { useMotionChoice } from './use-motion-choice';

const ROW = 'flex items-center justify-between gap-2 px-2.5 py-1.5';
const NAME = 'text-sm font-medium text-mute';

/** The themes (FR-100, FR-187), as round samples with their names, and movement (FR-188): two rows of the profile menu. */
export function AppearanceChoice({
  theme,
  onChoose,
}: {
  theme: UiTheme;
  onChoose: (theme: UiTheme) => void;
}) {
  const t = useTranslations();
  const [motion, chooseMotion] = useMotionChoice();
  const label = t('profileMenu.appearance');
  const movement = t('appearance.motion');
  return (
    <>
      <div role="none" data-menu-entry="appearance" className="px-2.5 py-1.5">
        <span aria-hidden="true" className={`flex justify-between gap-2 ${NAME}`}>
          {label}
          <span className="text-ink">{t(`appearance.${theme}`)}</span>
        </span>
        <div role="group" aria-label={label} className="mt-1.5 grid grid-cols-5 gap-y-1">
          {UI_THEMES.map((value) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={value === theme}
              tabIndex={-1}
              title={t(`appearance.${value}`)}
              className="press grid size-10 place-items-center justify-self-center rounded-full border-2 border-transparent transition-[border-color] hover:border-line aria-checked:border-accent"
              onClick={() => onChoose(value)}
            >
              <ThemeDot theme={value} />
              <span className="sr-only">{t(`appearance.${value}`)}</span>
            </button>
          ))}
        </div>
      </div>
      <div role="none" data-menu-entry="motion" className={ROW}>
        <span aria-hidden="true" className={NAME}>
          {movement}
        </span>
        <MenuSegmented label={movement} count={2} index={motion === 'on' ? 0 : 1}>
          {(['on', 'off'] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="menuitemradio"
              aria-checked={value === motion}
              tabIndex={-1}
              className={menuSegmentClasses(value === motion)}
              onClick={() => chooseMotion(value)}
            >
              {t(value === 'on' ? 'appearance.motionOn' : 'appearance.motionOff')}
            </button>
          ))}
        </MenuSegmented>
      </div>
    </>
  );
}

/**
 * The same page in the other language (FR-057), as a row of the profile menu. With `onChoose` the choice is saved first
 * (DEF-063), so the next sign-in opens in it; the page changes also when saving fails.
 */
export function LanguageChoice({
  onNavigate,
  onChoose,
}: {
  onNavigate: () => void;
  onChoose?: (language: Locale) => Promise<unknown>;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const router = useRouter();
  const label = t('profileMenu.language');
  const choose = (event: MouseEvent, value: Locale) => {
    onNavigate();
    if (!onChoose || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    const open = () => router.push(pathname, { locale: value });
    onChoose(value).then(open, open);
  };
  return (
    <div role="none" data-menu-entry="language" className={ROW}>
      <span aria-hidden="true" className={NAME}>
        {label}
      </span>
      <MenuSegmented label={label} count={LOCALES.length} index={LOCALES.indexOf(locale)}>
        {LOCALES.map((value) => (
          <Link
            key={value}
            href={pathname}
            locale={value}
            prefetch={false}
            lang={value}
            hrefLang={value}
            role="menuitemradio"
            aria-checked={value === locale}
            tabIndex={-1}
            className={menuSegmentClasses(value === locale)}
            onClick={(event) => choose(event, value)}
          >
            {t(`languageSwitch.${value}`)}
          </Link>
        ))}
      </MenuSegmented>
    </div>
  );
}
