import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { staffUser } from '@/app/_server/staff';
import { StaffSignInFlow } from '@/components/admin/staff-sign-in-flow';
import { SignedOutFrame } from '@/components/signed-out-frame';

/** US-128 (API-198, API-199): the staff sign-in. It has no sign-up and no link to the customer app. */
export default async function StaffSignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await staffUser()) redirect(`/${locale}/admin`);
  const t = await getTranslations('admin.signIn');
  const { ended } = await searchParams;
  return (
    <SignedOutFrame title={t('title')} intro={t('intro')} testId="staff-sign-in">
      {ended === '1' ? (
        <p role="status" className="mt-4 rounded-control bg-info-bg p-3 text-sm text-info">
          {t('ended')}
        </p>
      ) : null}
      <StaffSignInFlow />
    </SignedOutFrame>
  );
}
