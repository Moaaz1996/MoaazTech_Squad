import type { CSSProperties, ReactNode } from 'react';

/**
 * CR-011 tabs with a sliding indicator (design-system.md §5, §8): equal-width items on a `--surface-2` track; the
 * current one sits on a raised surface "pill" that slides with `translate` (260 ms, off under reduced motion).
 * On narrow screens the track scrolls inside its own container, never the page.
 *
 * `TabTrack` only draws the track and the indicator; the items keep their own semantics: links with
 * `aria-current="page"` for page tabs, `role="tab"` buttons for in-page tabs.
 */
export function TabTrack({
  count,
  index,
  children,
  label,
  role,
  testId,
}: {
  count: number;
  /** Index of the current item (−1: none, no indicator). */
  index: number;
  children: ReactNode;
  label: string;
  role?: 'tablist';
  testId?: string;
}) {
  const style = { '--tab-n': count, '--tab-i': Math.max(0, index) } as CSSProperties;
  return (
    <div className="-mx-1 overflow-x-auto px-1 pb-1">
      <div
        role={role}
        aria-label={role ? label : undefined}
        style={style}
        data-testid={testId}
        className="relative inline-grid min-w-full auto-cols-[minmax(6.5rem,1fr)] grid-flow-col rounded-control bg-surface-2 p-1 sm:min-w-0"
      >
        {index >= 0 ? (
          <span
            aria-hidden="true"
            data-testid="tab-indicator"
            className="pointer-events-none absolute inset-y-1 start-1 w-[calc((100%-0.5rem)/var(--tab-n))] translate-x-[calc(var(--tab-i)*100%)] rounded-[9px] bg-surface shadow-card transition-[translate] duration-[260ms] ease-smooth rtl:translate-x-[calc(var(--tab-i)*-100%)]"
          />
        ) : null}
        {children}
      </div>
    </div>
  );
}

/** The look of one tab item (link or button) on the track. */
export function tabItemClasses(current: boolean): string {
  return `relative z-10 flex min-h-9 items-center justify-center gap-1.5 rounded-[9px] px-3 text-sm font-semibold whitespace-nowrap transition-colors duration-200 ${
    current ? 'text-ink' : 'text-mute hover:text-ink'
  }`;
}
