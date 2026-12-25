import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { staffUser } from '@/app/_server/staff';
import { StaffPasswordResetFlow } from '@/components/admin/staff-password-reset-flow';
import { SignedOutFrame } from '@/components/signed-out-frame';

/** US-135 (API-224, API-225): the forgotten portal password. */
export default async function StaffForgotPasswordPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await staffUser()) redirect(`/${locale}/admin`);
  const t = await getTranslations('admin.reset');
  return (
    <SignedOutFrame title={t('title')} intro={t('intro')} testId="staff-reset">
      <StaffPasswordResetFlow />
    </SignedOutFrame>
  );
}
