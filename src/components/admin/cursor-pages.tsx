import { useTranslations } from 'next-intl';

import { Link } from '@/lib/i18n/navigation';

import { buttonClasses } from '../ui/button';

/** Back to the newest entries and on to older ones; the filters stay. No prefetch: opening some pages is audited. */
export function CursorPages({
  pathname,
  query,
  cursor,
  nextCursor,
}: {
  pathname: string;
  query: Record<string, string>;
  cursor: string | undefined;
  nextCursor: string | null;
}) {
  const t = useTranslations('admin.pages');
  if (!cursor && !nextCursor) return null;
  const link = buttonClasses('secondary', 'sm');
  return (
    <nav aria-label={t('label')} className="mt-4 flex flex-wrap gap-2">
      {cursor ? (
        <Link href={{ pathname, query }} prefetch={false} className={link}>
          {t('first')}
        </Link>
      ) : null}
      {nextCursor ? (
        <Link href={{ pathname, query: { ...query, cursor: nextCursor } }} prefetch={false} className={link}>
          {t('next')}
        </Link>
      ) : null}
    </nav>
  );
}
