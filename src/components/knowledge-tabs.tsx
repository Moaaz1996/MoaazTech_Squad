'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/lib/i18n/navigation';

import { useIsAdmin } from './account-role';
import { TabTrack, tabItemClasses } from './ui/tabs';

const TABS = [
  ['/knowledge', 'tabFiles', 'tab-files'],
  ['/knowledge/items', 'tabItems', 'tab-items'],
  ['/knowledge/suggestions', 'tabSuggestions', 'tab-suggestions'],
] as const;

/**
 * FR-095 (US-058): the three tabs of the Knowledge page; the current one is marked for assistive technology.
 * CR-020 C2b (RULE-107): a member decides nothing about shared knowledge, so has no Suggestions tab.
 * CR-011: drawn on the sliding tab track (design-system.md §5, §8).
 */
export function KnowledgeTabs() {
  const t = useTranslations('knowledge');
  const pathname = usePathname();
  const isAdmin = useIsAdmin();
  const tabs = isAdmin ? TABS : TABS.filter(([href]) => href !== '/knowledge/suggestions');
  const index = tabs.findIndex(([href]) => href === pathname);
  return (
    <nav aria-label={t('tabsLabel')}>
      <TabTrack count={tabs.length} index={index} label={t('tabsLabel')}>
        {tabs.map(([href, key, testId]) => {
          const current = pathname === href;
          return (
            <Link
              key={href}
              href={href}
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
