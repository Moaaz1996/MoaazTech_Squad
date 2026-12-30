import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { AppSwitches } from '@/components/admin/app-switches';
import { SettingsTabs } from '@/components/admin/settings-tabs';
import { PageHeader } from '@/components/ui/card';

/** CR-035 (US-153, RULE-155; API-226, API-227): which apps customers may connect, and how many did. */
export default async function AppSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.settings');
  const { staff, env } = container();
  const [{ openApps }, use] = await Promise.all([staff.settings(), staff.appUse()]);
  return (
    <>
      <PageHeader title={t('title')} />
      <SettingsTabs />
      <AppSwitches
        initial={openApps}
        registered={{
          microsoft_calendar: Boolean(env.MICROSOFT_APPS_CLIENT_ID && env.MICROSOFT_APPS_CLIENT_SECRET),
          google_calendar: Boolean(env.GOOGLE_APPS_CLIENT_ID && env.GOOGLE_APPS_CLIENT_SECRET),
        }}
        accounts={Object.fromEntries(use.map((u) => [u.app, u.accounts]))}
        canChange={user.isPlatformOwner}
      />
    </>
  );
}
