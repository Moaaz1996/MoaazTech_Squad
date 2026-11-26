import { setRequestLocale } from 'next-intl/server';

import { reportPageData } from '@/app/_server/report-page';
import { currentUser } from '@/app/_server/session';
import { ReportScreen } from '@/components/report-screens';

/** A daily report opened from its notification (link `/reports/<id>`). */
export default async function ReportPage({
  params,
}: {
  params: Promise<{ locale: string; reportId: string }>;
}) {
  const { locale, reportId } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null;
  const data = await reportPageData(user.accountId);
  const selected = /^[0-9a-f-]{36}$/u.test(reportId) ? reportId : null;
  return (
    <ReportScreen
      initial={data.reports}
      selectedId={selected}
      agents={data.agents}
      settings={data.settings}
    />
  );
}
