import { getTranslations, setRequestLocale } from 'next-intl/server';

import { staffPage } from '@/app/_server/staff-pages';
import { LoginFinder } from '@/components/admin/login-finder';
import { NoStaffPermission } from '@/components/admin/no-staff-permission';
import { PageHeader } from '@/components/ui/card';
import { LINK } from '@/components/ui/field';
import { toLocale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import { staffCan } from '@/modules/staff-auth';

/** US-116 (API-178, API-179; RULE-123): find one customer login, deactivate it and activate it again. */
export default async function StaffLoginsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations('admin.logins');
  const page = await staffPage(locale, 'accounts.state');
  if (!page) return <NoStaffPermission title={t('title')} />;
  const mayOpenAccounts = staffCan(page.user, 'accounts.view');
  return (
    <>
      {mayOpenAccounts ? (
        <p className="mb-3 text-sm">
          <Link href="/admin/accounts" prefetch={false} className={LINK}>
            {t('back')}
          </Link>
        </p>
      ) : null}
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <LoginFinder mayOpenAccounts={mayOpenAccounts} />
    </>
  );
}
