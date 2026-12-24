import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { PlatformSettingsForm } from '@/components/admin/platform-settings-form';
import { PageHeader } from '@/components/ui/card';

/** US-127 (API-226, API-227; CR-021): settings of the whole platform. Every staff member sees them, the owner changes them. */
export default async function PlatformSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.settings');
  return (
    <>
      <PageHeader title={t('title')} />
      <PlatformSettingsForm settings={await container().staff.settings()} canChange={user.isPlatformOwner} />
    </>
  );
}
