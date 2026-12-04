import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { KnowledgeTabs } from '@/components/knowledge-tabs';

/** FR-095 (US-058, CR-009): one Knowledge page with the tabs Files, Knowledge items and Suggestions. */
export default async function KnowledgeLayout({ children }: { children: ReactNode }) {
  const t = await getTranslations('knowledge');
  return (
    <>
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <KnowledgeTabs />
      <div className="mt-6">{children}</div>
    </>
  );
}
