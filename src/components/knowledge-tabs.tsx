'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/lib/i18n/navigation';

import { useAppPath } from './use-app-path';
import { TabTrack, tabItemClasses } from './ui/tabs';

const TABS = [
  ['/knowledge', 'tabFiles', 'tab-files'],
  ['/knowledge/items', 'tabItems', 'tab-items'],
  ['/knowledge/suggestions', 'tabSuggestions', 'tab-suggestions'],
  ['/knowledge/memory', 'tabMemory', 'tab-memory'],
  ['/knowledge/trash', 'tabTrash', 'tab-trash'],
] as const;

/**
 * FR-095 (US-058): the tabs of the Knowledge page; the current one is marked for assistive technology.
 * CR-011: drawn on the sliding tab track (design-system.md §5, §8).
 */
export function KnowledgeTabs() {
  const t = useTranslations('knowledge');
  const pathname = usePathname();
  const path = useAppPath();
  const index = TABS.findIndex(([href]) => path(href) === pathname);
  return (
    <nav aria-label={t('tabsLabel')}>
      <TabTrack count={TABS.length} index={index} label={t('tabsLabel')}>
        {TABS.map(([href, key, testId]) => {
          const current = pathname === path(href);
          return (
            <Link
              key={href}
              href={path(href)}
              aria-current={current ? 'page' : undefined}
              data-testid={testId}
              className={tabItemClasses(current)}
            >
              {t(key)}
            </Link>
          );
        })}
      </TabTrack>
    </nav>
  );
}
