import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { NewAccountForm } from '@/components/new-account-form';
import { PageHeader } from '@/components/ui/card';
import { toLocale } from '@/lib/i18n/config';

/** CR-020 C2 (US-106, API-136): another account for the same login, from the account menu. */
export default async function NewAccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user) return null; // the layout redirects signed-out visitors
  const t = await getTranslations('newAccount');
  const { accounts } = await container().accounts.mine(user.userId, toLocale(locale));
  return (
    <>
      <PageHeader title={t('title')} />
      <NewAccountForm individualTaken={accounts.some((a) => a.type === 'individual')} />
    </>
  );
}
