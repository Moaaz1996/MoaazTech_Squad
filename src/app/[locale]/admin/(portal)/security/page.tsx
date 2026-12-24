import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { StaffSecurity } from '@/components/admin/staff-security';
import { PageHeader } from '@/components/ui/card';

/** US-133, US-134 (API-221, API-222): the staff member's own backup codes and authenticator app. */
export default async function StaffSecurityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.security');
  const { remaining, total, lowWarning } = await container().staffAuth.backupCodeStatus(user);
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <StaffSecurity remaining={remaining} total={total} low={lowWarning} />
    </>
  );
}
