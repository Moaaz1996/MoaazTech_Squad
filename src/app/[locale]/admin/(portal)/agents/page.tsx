import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage, pageOfList } from '@/app/_server/rows';
import { staffPage } from '@/app/_server/staff-pages';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { AddressPages } from '@/components/ui/address-pages';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { LINK } from '@/components/ui/field';
import { Table } from '@/components/ui/table';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

/** US-113 (API-187; RULE-114): the agents of the platform. */
export default async function StaffAgentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.agents');
  const page = await staffPage(locale, 'catalogue.manage');
  if (!page) return <NoStaffPermission title={t('title')} />;
  const list = await listPage('agents', searchParams);
  const { items, paging } = pageOfList(await container().catalogue.list(page.user.staffId), list);
  return (
    <>
      <PageHeader
        title={t('title')}
        subtitle={t('intro')}
        action={
          <Link href="/admin/agents/new" prefetch={false} className={buttonClasses('primary', 'sm')}>
            {t('new')}
          </Link>
        }
      />
      <Table
        caption={t('title')}
        captionHidden
        testId="catalogue-agents"
        rows={items}
        rowKey={(a) => a.id}
        rowHeader
        empty={t('empty')}
        columns={[
          {
            key: 'name',
            header: t('name'),
            cell: (a) => (
              <>
                <Link href={`/admin/agents/${a.id}`} prefetch={false} className={LINK}>
                  <bdi>{locale === 'ar' ? a.nameAr : a.nameEn}</bdi>
                </Link>
                <span className="block text-xs text-mute">{locale === 'ar' ? a.roleAr : a.roleEn}</span>
              </>
            ),
          },
          {
            key: 'state',
            header: t('state'),
            cell: (a) => (
              <span className="flex flex-wrap gap-1">
                <Chip tone={a.enabled ? 'ok' : 'neutral'}>
                  {t(a.version === null ? 'notPublished' : a.enabled ? 'on' : 'off')}
                </Chip>
                {a.pendingVersion ? <Chip tone="warn">{t('waits')}</Chip> : null}
                {a.draftVersion ? <Chip tone="info">{t('state_draft')}</Chip> : null}
              </span>
            ),
          },
          {
            key: 'visibility',
            header: t('visibility'),
            cell: (a) =>
              a.visibility === 'all' ? t('visibility_all') : t('restrictedTo', { count: a.allowedAccounts }),
          },
          { key: 'version', header: t('version'), numeric: true, cell: (a) => a.version ?? '-' },
        ]}
      />
      <AddressPages list="agents" name={t('title')} paging={paging} rows={list.rows} />
    </>
  );
}
