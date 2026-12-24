import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { staffUser } from '@/app/_server/staff';
import { EnrolAppScreen } from '@/components/admin/enrol-app-screen';
import { StaffSignOut } from '@/components/admin/staff-sign-out';
import { SignedOutFrame } from '@/components/signed-out-frame';

/** US-130 (API-216, API-217; RULE-134): the last step of the set-up; nothing else of the portal opens before it. */
export default async function EnrolAppPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await staffUser();
  if (!user) redirect(`/${locale}/admin/sign-in`);
  if (!user.enrolmentOnly) redirect(`/${locale}/admin`);
  const t = await getTranslations('admin.app');
  return (
    <SignedOutFrame title={t('title')} testId="staff-enrol-app">
      <EnrolAppScreen />
      <div className="mt-4 text-center">
        <StaffSignOut />
      </div>
    </SignedOutFrame>
  );
}
