'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';

import { Link } from '@/lib/i18n/navigation';

import { useIsAdmin } from './account-role';
import { REPORT_TABS, sectionTabs, type SectionTab } from './nav-items';
import { TabTrack, tabItemClasses } from './ui/tabs';

/** CR-034 (FR-189, RULE-172): the pages that share one entry of the menu, as tabs above them. Their addresses stay as they were. */
export function SectionTabs({ pathname, organization }: { pathname: string; organization: boolean }) {
  const isAdmin = useIsAdmin();
  const tabs = sectionTabs(pathname, { isAdmin, organization });
  return tabs ? <Track {...tabs} name={tabs.tabs === REPORT_TABS ? 'reportTabs' : 'settingsTabs'} /> : null;
}

function Track({
  shown,
  active,
  name,
}: {
  shown: readonly SectionTab[];
  active: string;
  name: 'reportTabs' | 'settingsTabs';
}) {
  const t = useTranslations(name);
  const fit = name === 'settingsTabs';
  const nav = useRef<HTMLElement>(null);
  // On a phone the row is wider than the screen: the open tab is brought into view inside the row, the page stays.
  useEffect(() => {
    const link = nav.current?.querySelector<HTMLElement>('[aria-current=page]');
    const row = link?.closest<HTMLElement>('.overflow-x-auto');
    if (!link || !row) return;
    const [a, b] = [link.getBoundingClientRect(), row.getBoundingClientRect()];
    row.scrollLeft += a.left + a.width / 2 - (b.left + b.width / 2);
  }, [active]);
  return (
    <nav ref={nav} aria-label={t('label')} className="mb-5" data-testid="section-tabs">
      <TabTrack
        count={shown.length}
        index={shown.findIndex((tab) => tab.href === active)}
        label={t('label')}
        fit={fit}
      >
        {shown.map(({ href, key }) => (
          <Link
            key={href}
            href={href}
            aria-current={href === active ? 'page' : undefined}
            className={tabItemClasses(href === active, fit)}
          >
            {t(key)}
          </Link>
        ))}
      </TabTrack>
    </nav>
  );
}
