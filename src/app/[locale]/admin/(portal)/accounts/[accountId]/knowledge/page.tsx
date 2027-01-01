import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { platformOwnerPage } from '@/app/_server/staff-pages';
import { CustomerKnowledge } from '@/components/admin/customer-knowledge';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PageHeader } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { staffAccountIdSchema } from '@/modules/staff';

/** US-123 (API-174..API-177; RULE-130): the platform owner alone. Opening this page shows nothing of the customer yet. */
export default async function CustomerKnowledgePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale: raw, accountId } = await params;
  const locale = toLocale(raw);
  setRequestLocale(locale);
  const t = await getTranslations('admin.knowledge');
  if (!(await platformOwnerPage(locale, 'knowledge.open'))) return <NoStaffPermission title={t('title')} />;
  if (!staffAccountIdSchema.safeParse(accountId).success) notFound();
  const name = (await container().staff.accountNames([accountId])).get(accountId);
  if (!name) notFound();
  const { rows } = await listPage('customer-knowledge', searchParams);
  return (
    <>
      <p className="mb-3 text-sm">
        <Link href={`/admin/accounts/${accountId}`} prefetch={false} className={LINK}>
          <bdi>{name}</bdi>
        </Link>
      </p>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <CustomerKnowledge accountId={accountId} rows={rows} />
    </>
  );
}
