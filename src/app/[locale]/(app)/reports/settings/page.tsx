import { getTranslations, setRequestLocale } from 'next-intl/server';

import { reportSettings } from '@/app/_server/report-page';
import { currentUser } from '@/app/_server/session';
import { ReportSettingsForm } from '@/components/report-settings';
import { PageHeader } from '@/components/ui/card';

/** FR-027, FR-209 (RULE-193): on or off, time, language and channels of the daily report. */
export default async function ReportSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const t = await getTranslations('reports');
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('settingsIntro')} />
      <ReportSettingsForm initial={await reportSettings(user.accountId)} />
    </>
  );
}
