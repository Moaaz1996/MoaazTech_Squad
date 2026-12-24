import { getTranslations, setRequestLocale } from 'next-intl/server';

import { staffPage } from '@/app/_server/staff-pages';
import { CatalogueAgentForm } from '@/components/admin/catalogue-agent-form';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PageHeader } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

/** US-113 (API-188): a new agent starts as a draft and reaches nobody until it is published, switched on and in a plan. */
export default async function NewStaffAgentPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.agents');
  const page = await staffPage(locale, 'catalogue.manage');
  if (!page) return <NoStaffPermission title={t('new')} />;
  return (
    <>
      <p className="mb-3 text-sm">
        <Link href="/admin/agents" prefetch={false} className={LINK}>
          {t('back')}
        </Link>
      </p>
      <PageHeader title={t('new')} subtitle={t('newHelp')} />
      <CatalogueAgentForm isOwner={page.user.isPlatformOwner} />
    </>
  );
}
