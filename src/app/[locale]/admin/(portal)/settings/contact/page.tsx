import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { ContactForm } from '@/components/admin/contact-form';
import { SettingsTabs } from '@/components/admin/settings-tabs';
import { PageHeader } from '@/components/ui/card';

/** CR-031 (US-159, API-226, API-227; RULE-162): the contact address of the landing page. Every staff member sees it, the owner changes it. */
export default async function ContactSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.settings');
  const { contactEmail } = await container().staff.settings();
  return (
    <>
      <PageHeader title={t('title')} />
      <SettingsTabs />
      <ContactForm email={contactEmail} canChange={user.isPlatformOwner} />
    </>
  );
}
