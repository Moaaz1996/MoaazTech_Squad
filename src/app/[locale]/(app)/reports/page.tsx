import { setRequestLocale } from 'next-intl/server';

import { reportPageData } from '@/app/_server/report-page';
import { currentUser } from '@/app/_server/session';
import { ReportScreen } from '@/components/report-screens';

/** US-026, US-027: daily reports, proposals to decide, report settings. */
export default async function ReportsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const data = await reportPageData(user.accountId);
  return (
    <ReportScreen initial={data.reports} selectedId={null} agents={data.agents} settings={data.settings} />
  );
}
