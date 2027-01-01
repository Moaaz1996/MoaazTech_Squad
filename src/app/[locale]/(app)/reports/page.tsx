import { setRequestLocale } from 'next-intl/server';

import { reportPageData } from '@/app/_server/report-page';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { ReportScreen } from '@/components/report-screens';

/** US-026, US-027, US-186: the daily reports by month, and the open one with its proposals to decide. */
export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const data = await reportPageData(user.accountId, await listPage('reports', searchParams, 10));
  return <ReportScreen {...data} selectedId={null} />;
}
