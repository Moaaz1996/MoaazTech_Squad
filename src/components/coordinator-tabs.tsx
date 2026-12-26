'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/lib/i18n/navigation';

import { useAppPath, useInWorkspace } from './use-app-path';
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
  const path = useAppPath();
  // CR-028: the workspace has no meetings.
  const inWorkspace = useInWorkspace();
  const tabs = TABS.filter(([href]) => !inWorkspace || href !== '/meetings');
  const index = tabs.findIndex(([href]) => path(href) === pathname);
  return (
    <nav aria-label={t('navLabel')}>
      <TabTrack count={tabs.length} index={index} label={t('navLabel')}>
        {tabs.map(([href, key]) => {
          const current = path(href) === pathname;
          return (
            <Link
              key={href}
              href={path(href)}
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
