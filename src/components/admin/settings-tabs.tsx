'use client';

import { useTranslations } from 'next-intl';

import { Link, usePathname } from '@/lib/i18n/navigation';

import { TabTrack, tabItemClasses } from '../ui/tabs';

const TABS = [
  ['/admin/settings', 'tabGeneral'],
  ['/admin/settings/contact', 'tabContact'],
  ['/admin/settings/channels', 'tabChannels'],
  ['/admin/settings/apps', 'tabApps'],
] as const;

/** The pages of the settings (CR-031). */
export function SettingsTabs() {
  const t = useTranslations('admin.settings');
  const pathname = usePathname();
  return (
    <nav aria-label={t('tabs')} className="mb-6 max-w-2xl">
      <TabTrack count={TABS.length} index={TABS.findIndex(([href]) => href === pathname)} label={t('tabs')}>
        {TABS.map(([href, key]) => (
          <Link
            key={href}
            href={href}
            prefetch={false}
            aria-current={href === pathname ? 'page' : undefined}
            className={tabItemClasses(href === pathname)}
          >
            {t(key)}
          </Link>
        ))}
      </TabTrack>
    </nav>
  );
}
