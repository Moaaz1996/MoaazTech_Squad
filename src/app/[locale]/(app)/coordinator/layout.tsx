import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { Link } from '@/lib/i18n/navigation';

/** Coordinator (US-032..US-034): Today, reminders, tasks and notes. */
export default async function CoordinatorLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('coordinator');
  return (
    <>
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <nav aria-label={t('navLabel')} className="mt-3">
        <ul className="flex flex-wrap gap-2 text-sm font-medium">
          {(
            [
              ['/coordinator', 'navToday'],
              ['/coordinator/reminders', 'navReminders'],
              ['/coordinator/tasks', 'navTasks'],
              ['/coordinator/notes', 'navNotes'],
              ['/meetings', 'navMeetings'],
            ] as const
          ).map(([href, key]) => (
            <li key={href}>
              <Link
                href={href}
                className="inline-block rounded-md border border-slate-300 bg-surface px-3 py-1.5 hover:bg-slate-50"
              >
                {t(key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-6">{children}</div>
    </>
  );
}
