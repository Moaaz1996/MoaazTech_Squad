import { getTranslations, setRequestLocale } from 'next-intl/server';

import { requireStaffPage } from '@/app/_server/staff';
import { StaffDashboard } from '@/components/admin/staff-dashboard';
import { PageHeader } from '@/components/ui/card';

/**
 * US-138 (API-233; CR-022): the first page after the sign-in. The browser asks for the numbers, because "today" is the day in
 * the viewer's own time zone (RULE-141).
 */
export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await requireStaffPage(locale);
  const t = await getTranslations('admin.dashboard');
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <StaffDashboard />
    </>
  );
}
