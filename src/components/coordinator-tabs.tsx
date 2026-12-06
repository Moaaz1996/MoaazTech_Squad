'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/lib/i18n/navigation';

import { TabTrack, tabItemClasses } from './ui/tabs';

const TABS = [
  ['/coordinator', 'navToday'],
  ['/coordinator/reminders', 'navReminders'],
  ['/coordinator/tasks', 'navTasks'],
  ['/coordinator/notes', 'navNotes'],
  ['/meetings', 'navMeetings'],
] as const;

/**
 * Coordinator sections (US-032..US-034) on the sliding tab track (CR-011, design-system.md §5, §8); the current
 * section carries `aria-current="page"`. Meetings is its own page (it leaves the Coordinator layout).
 */
export function CoordinatorTabs() {
  const t = useTranslations('coordinator');
  const pathname = usePathname();
  const index = TABS.findIndex(([href]) => href === pathname);
  return (
    <nav aria-label={t('navLabel')}>
      <TabTrack count={TABS.length} index={index} label={t('navLabel')}>
        {TABS.map(([href, key]) => {
          const current = href === pathname;
          return (
            <Link
              key={href}
              href={href}
              aria-current={current ? 'page' : undefined}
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
