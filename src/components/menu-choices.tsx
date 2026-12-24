'use client';

import { useLocale, useTranslations } from 'next-intl';

import { LOCALES, type Locale } from '@/lib/i18n/config';
import { Link, usePathname } from '@/lib/i18n/navigation';
import { UI_THEMES, type UiTheme } from '@/lib/theme';

import { MenuSegmented, menuSegmentClasses } from './ui/segmented-control';

const ROW = 'flex items-center justify-between gap-2 px-2.5 py-1.5';
const NAME = 'text-sm font-medium text-mute';

/** Light, dark or automatic (FR-100), as a row of the profile menu. */
export function AppearanceChoice({
  theme,
  onChoose,
}: {
  theme: UiTheme;
  onChoose: (theme: UiTheme) => void;
}) {
  const t = useTranslations();
  const label = t('profileMenu.appearance');
  return (
    <div role="none" data-menu-entry="appearance" className={ROW}>
      <span aria-hidden="true" className={NAME}>
        {label}
      </span>
      <MenuSegmented label={label} count={UI_THEMES.length} index={UI_THEMES.indexOf(theme)}>
        {UI_THEMES.map((value) => (
          <button
            key={value}
            type="button"
            role="menuitemradio"
            aria-checked={value === theme}
            tabIndex={-1}
            className={menuSegmentClasses(value === theme)}
            onClick={() => onChoose(value)}
          >
            {t(`appearance.${value}`)}
          </button>
        ))}
      </MenuSegmented>
    </div>
  );
}

/** The same page in the other language (FR-057), as a row of the profile menu. */
export function LanguageChoice({ onNavigate }: { onNavigate: () => void }) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const label = t('profileMenu.language');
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
            onClick={onNavigate}
          >
            {t(`languageSwitch.${value}`)}
          </Link>
        ))}
      </MenuSegmented>
    </div>
  );
}
