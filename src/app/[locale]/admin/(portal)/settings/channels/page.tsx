import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { requireStaffPage } from '@/app/_server/staff';
import { ChannelSwitch } from '@/components/admin/channel-switch';
import { SettingsTabs } from '@/components/admin/settings-tabs';
import { CARD, PageHeader, SectionTitle } from '@/components/ui/card';
import { HINT } from '@/components/ui/field';

/** CR-036 (US-171, RULE-173, RULE-174; API-226, API-227): opens Microsoft Teams for customers, and says why WhatsApp waits. */
export default async function ChannelSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await requireStaffPage(locale);
  const t = await getTranslations('admin.settings');
  const { staff, teamsVerifier } = container();
  const { teamsChannel } = await staff.settings();
  return (
    <>
      <PageHeader title={t('title')} />
      <SettingsTabs />
      <ChannelSwitch
        open={teamsChannel}
        registered={teamsVerifier !== null}
        canChange={user.isPlatformOwner}
      />
      <section className={`${CARD} mt-6 max-w-2xl p-4 sm:p-5`} aria-labelledby="whatsapp-title">
        <SectionTitle id="whatsapp-title">{t('whatsappTitle')}</SectionTitle>
        <p className={`mt-2 ${HINT}`}>{t('whatsappHelp')}</p>
      </section>
    </>
  );
}
