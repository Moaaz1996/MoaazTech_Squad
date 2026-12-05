import type { ReactNode } from 'react';

import { Icon, type IconName } from './icons';

/**
 * CR-011 empty state (design-system.md §8): an icon in a soft accent tile, one line and, where there is one, the
 * primary action. The text is the existing empty-list message of each screen.
 */
export function EmptyState({
  icon,
  children,
  action,
  testId,
}: {
  icon: IconName;
  children: ReactNode;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className="mt-4 flex flex-col items-center gap-3 rounded-card border border-dashed border-line bg-surface px-6 py-10 text-center"
    >
      <span
        aria-hidden="true"
        className="grid size-12 place-items-center rounded-[14px] bg-accent-soft text-accent-ink"
      >
        <Icon name={icon} size={24} />
      </span>
      <p className="max-w-prose text-mute">{children}</p>
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}
