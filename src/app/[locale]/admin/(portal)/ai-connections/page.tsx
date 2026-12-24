import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { staffPage } from '@/app/_server/staff-pages';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PlatformAiConnections } from '@/components/admin/platform-ai-connections';
import { PageHeader, SectionTitle } from '@/components/ui/card';
import { Table } from '@/components/ui/table';
import { intlLocaleOf, toLocale } from '@/lib/i18n/config';
import { AI_PROVIDERS, PROVIDER_INFO } from '@/modules/privacy';

const NUMBERS = ['accounts', 'working', 'invalid', 'outOfCredit'] as const;

/**
 * US-139 (API-234..API-238; CR-022, RULE-142): the platform's own AI connections, for the platform owner only (EC-271), and
 * how customers' connections are doing, as totals per provider.
 */
export default async function StaffAiConnectionsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.ai');
  const page = await staffPage(locale, 'accounts.view');
  if (!page) return <NoStaffPermission title={t('title')} />;
  const { user } = page;
  const { platformAi, staff } = container();
  const [own, customers] = await Promise.all([
    user.isPlatformOwner ? platformAi.list(user.staffId) : null,
    staff.customerConnections(user.staffId),
  ]);
  const number = new Intl.NumberFormat(intlLocaleOf(locale));
  const nameOf = (provider: string) => PROVIDER_INFO[provider as keyof typeof PROVIDER_INFO].displayName;
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      {own ? (
        <section aria-labelledby="own-title" className="mb-8">
          <SectionTitle id="own-title">{t('ownTitle')}</SectionTitle>
          <p className="mt-1 mb-4 max-w-prose text-sm text-mute">{t('ownHelp')}</p>
          <PlatformAiConnections
            connections={own}
            providers={AI_PROVIDERS.map((id) => ({ id, name: nameOf(id) }))}
          />
        </section>
      ) : null}
      <section aria-labelledby="customers-title">
        <SectionTitle id="customers-title">{t('customersTitle')}</SectionTitle>
        <p className="mt-1 mb-4 max-w-prose text-sm text-mute">
          {t('customersHelp')} {t('without', { count: customers.accountsWithoutConnection })}
        </p>
        <Table
          caption={t('customersTitle')}
          captionHidden
          testId="customer-connections"
          rows={customers.providers}
          rowKey={(p) => p.provider}
          rowHeader
          empty={t('customersEmpty')}
          columns={[
            { key: 'provider', header: t('provider'), cell: (p) => <bdi>{nameOf(p.provider)}</bdi> },
            ...NUMBERS.map((key) => ({
              key,
              header: t(`total_${key}`),
              numeric: true,
              cell: (p: (typeof customers.providers)[number]) => number.format(p[key]),
            })),
          ]}
        />
      </section>
    </>
  );
}
