import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { StaffSetupFlow } from '@/components/admin/staff-setup-flow';
import { FormMessage } from '@/components/form-message';
import { SignedOutFrame } from '@/components/signed-out-frame';
import { ThemeSync } from '@/components/theme-sync';
import { DEFAULT_UI_THEME } from '@/lib/theme';
import { staffSetupTokenSchema } from '@/modules/staff-auth';

export { staffMetadata as generateMetadata } from '@/app/_server/staff-metadata';

/**
 * US-130, US-131 (API-214, API-215; RULE-133): the one-time link of a staff member. An unknown, used and expired link look
 * the same. Opening the page does not use the link.
 */
export default async function StaffSetupPage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin.setup');
  const parsed = staffSetupTokenSchema.safeParse(token);
  const works = parsed.success && (await container().staffAuth.linkWorks(parsed.data));
  return (
    <>
      <ThemeSync theme={DEFAULT_UI_THEME} />
      <SignedOutFrame
        title={t('title')}
        intro={works ? t('intro') : undefined}
        testId={works ? 'staff-setup' : 'staff-setup-invalid'}
      >
        {works ? (
          <StaffSetupFlow setupToken={token} />
        ) : (
          <FormMessage kind="error">{t('linkOver')}</FormMessage>
        )}
      </SignedOutFrame>
    </>
  );
}
