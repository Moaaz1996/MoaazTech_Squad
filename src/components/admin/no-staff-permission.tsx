import { useTranslations } from 'next-intl';

import { FormMessage } from '../form-message';
import { PageHeader } from '../ui/card';

export function NoStaffPermission({ title }: { title: string }) {
  const t = useTranslations('admin');
  return (
    <>
      <PageHeader title={title} />
      <FormMessage kind="error">{t('noPermission')}</FormMessage>
    </>
  );
}
