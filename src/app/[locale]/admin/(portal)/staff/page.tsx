import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { listPage } from '@/app/_server/rows';
import { platformOwnerPage } from '@/app/_server/staff-pages';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { StaffTeam } from '@/components/admin/staff-team';
import { PageHeader } from '@/components/ui/card';
import { toLocale } from '@/lib/i18n/config';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';
import { ROLE_PERMISSIONS, STAFF_PERMISSIONS } from '@/modules/staff-auth';

/** US-117, US-131 (API-180..API-183, API-218; RULE-115): the people who run the platform. Platform owner only. */
export default async function StaffTeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.staff');
  if (!(await platformOwnerPage(locale, 'staff.manage'))) return <NoStaffPermission title={t('title')} />;
  const { rows } = await listPage('staff', searchParams);
  const { items } = await container().staffTeam.list();
  const now = container().clock.now().toISOString();
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <StaffTeam
        rows={rows}
        members={items.map((m) => ({
          staffId: m.staffId,
          email: m.email,
          role: m.role,
          permissions: m.permissions,
          status:
            m.status !== 'active' && (m.setupLinkExpiresAt ?? '') <= now ? ('link_over' as const) : m.status,
          linkUntil: m.setupLinkExpiresAt
            ? formatDateTime(new Date(m.setupLinkExpiresAt), locale, DEFAULT_TIME_ZONE)
            : null,
        }))}
        allPermissions={STAFF_PERMISSIONS}
        rolePermissions={ROLE_PERMISSIONS}
      />
    </>
  );
}
