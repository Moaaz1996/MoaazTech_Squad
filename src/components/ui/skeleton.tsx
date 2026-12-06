import { useTranslations } from 'next-intl';

/**
 * CR-011 skeleton loader (design-system.md §5, §8): tinted bars with a light sweep (1.4 s) while a list loads;
 * under reduced motion the sweep is hidden and a static tint stays. The bars are decorative; the text "Loading…"
 * is read by screen readers and the list container carries `aria-busy`.
 */
export function Skeleton({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton block h-3 ${className}`.trim()} />;
}

/** Placeholder rows for a list or table that is loading. */
export function SkeletonList({ rows = 3, label }: { rows?: number; label?: string }) {
  const t = useTranslations('ui');
  return (
    <div data-testid="skeleton" className="space-y-2">
      <span className="sr-only">{label ?? t('loading')}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex items-center gap-3 rounded-card border border-line bg-surface p-4"
        >
          <span className="skeleton size-9 shrink-0 rounded-[10px]" />
          <span className="flex-1 space-y-2">
            <span className={`skeleton block h-3 ${i % 2 ? 'w-2/3' : 'w-1/2'}`} />
            <span className={`skeleton block h-2.5 ${i % 2 ? 'w-1/3' : 'w-2/5'}`} />
          </span>
        </div>
      ))}
    </div>
  );
}
