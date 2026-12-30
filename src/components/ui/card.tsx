import type { HTMLAttributes, ReactNode } from 'react';

/** CR-011 card (design-system.md §4, §8): surface, radius 16, theme elevation (shadow in light, line in dark). */
export const CARD = 'card-lit rounded-card border border-line bg-surface shadow-card';

/** Page title typography (H1 28/36, 24/32 on phones); `PageHeader` uses it. */
export const PAGE_TITLE = 'text-2xl leading-8 font-bold break-words sm:text-[28px] sm:leading-9';
/** Section title typography (H2 21/30, 19/28 on phones). */
export const SECTION_TITLE = 'text-[19px] leading-7 font-semibold sm:text-[21px] sm:leading-[30px]';

export function Card({
  className = '',
  children,
  as: Tag = 'div',
  ...rest
}: HTMLAttributes<HTMLElement> & { as?: 'div' | 'section' | 'article' | 'li'; children: ReactNode }) {
  return (
    <Tag className={`${CARD} p-4 sm:p-5 ${className}`.trim()} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * CR-011 page header: the title in Readex Pro (H1 28/36, 24/32 on phones), an optional subtitle and the page's
 * primary action at the inline end.
 */
export function PageHeader({
  title,
  subtitle,
  action,
  id,
  titleTestId,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  /** The heading id (for `aria-labelledby` on the page section). */
  id?: string;
  titleTestId?: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 id={id} data-testid={titleTestId} className={PAGE_TITLE}>
          {title}
        </h1>
        {subtitle ? <p className="mt-1 max-w-prose text-mute">{subtitle}</p> : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
    </div>
  );
}

/** A section heading inside a page (H2 21/30, 19/28 on phones). */
export function SectionTitle({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className={SECTION_TITLE}>
      {children}
    </h2>
  );
}
