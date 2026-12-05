'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/lib/i18n/navigation';

const TABS = [
  ['/knowledge', 'tabFiles', 'tab-files'],
  ['/knowledge/items', 'tabItems', 'tab-items'],
  ['/knowledge/suggestions', 'tabSuggestions', 'tab-suggestions'],
] as const;

/** FR-095 (US-058): the three tabs of the Knowledge page; the current one is marked for assistive technology. */
export function KnowledgeTabs() {
  const t = useTranslations('knowledge');
  const pathname = usePathname();
  return (
    <nav aria-label={t('tabsLabel')} className="mt-3">
      <ul className="flex flex-wrap gap-2 text-sm font-medium">
        {TABS.map(([href, key, testId]) => {
          const current = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                data-testid={testId}
                className={`inline-block rounded-md border px-3 py-1.5 ${
                  current
                    ? 'border-brand-700 bg-brand-700 text-white'
                    : 'border-slate-300 bg-surface hover:bg-slate-50'
                }`}
              >
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
