import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { DailySummaryForm } from '@/components/admin/daily-summary-form';
import { PlatformSettingsForm } from '@/components/admin/platform-settings-form';
import { SettingsTabs } from '@/components/admin/settings-tabs';
import { PageHeader } from '@/components/ui/card';
import { DAILY_SUMMARY_TOPICS } from '@/modules/staff';

/** US-127 (API-226, API-227; CR-021, DEV-261): settings of the whole platform. Every staff member sees them, the owner changes them. */
export default async function PlatformSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.settings');
  const settings = await container().staff.settings();
  return (
    <>
      <PageHeader title={t('title')} />
      <SettingsTabs />
      <PlatformSettingsForm settings={settings} canChange={user.isPlatformOwner} />
      <DailySummaryForm
        summary={settings.dailySummary}
        allTopics={DAILY_SUMMARY_TOPICS}
        canChange={user.isPlatformOwner}
      />
    </>
  );
}
