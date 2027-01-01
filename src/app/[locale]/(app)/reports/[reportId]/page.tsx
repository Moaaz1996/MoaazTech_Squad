import { setRequestLocale } from 'next-intl/server';

import { reportPageData } from '@/app/_server/report-page';
import { listPage } from '@/app/_server/rows';
import { currentUser } from '@/app/_server/session';
import { ReportScreen } from '@/components/report-screens';

/** A daily report opened from its notification (link `/reports/<id>`). */
export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; reportId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, reportId } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null;
  const data = await reportPageData(user.accountId, await listPage('reports', searchParams, 10));
  return <ReportScreen {...data} selectedId={/^[0-9a-f-]{36}$/u.test(reportId) ? reportId : null} />;
}
