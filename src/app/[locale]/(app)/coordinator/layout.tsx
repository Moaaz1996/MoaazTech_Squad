import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { CoordinatorTabs } from '@/components/coordinator-tabs';
import { PageHeader } from '@/components/ui/card';

/** Coordinator (US-032..US-034): Today, reminders, tasks and notes. */
export default async function CoordinatorLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('coordinator');
  return (
    <>
      <PageHeader title={t('title')} subtitle={t('subtitle')} />
      <CoordinatorTabs />
      <div className="mt-6">{children}</div>
    </>
  );
}
