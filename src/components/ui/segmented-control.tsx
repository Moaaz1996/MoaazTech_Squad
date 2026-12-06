'use client';

import { useId, type CSSProperties, type ReactNode } from 'react';

import { nonCredentialInputProps } from '../form-fields';

/**
 * CR-011 segmented control (design-system.md §8): native radio buttons in a group, so arrow keys, screen readers
 * and forms work as usual; the selected option sits on an indicator that slides (transform only, 260 ms, off
 * under reduced motion). Used for the appearance choice (FR-100).
 */
export function SegmentedControl<T extends string>({
  name,
  label,
  options,
  value,
  onChange,
  disabled = false,
  size = 'md',
}: {
  name: string;
  /** The group's accessible name. */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
}) {
  const id = useId();
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const style = { '--seg-n': options.length, '--seg-i': index } as CSSProperties;
  return (
    <div
      role="radiogroup"
      aria-label={label}
      style={style}
      className="relative inline-grid auto-cols-fr grid-flow-col rounded-control border border-line bg-surface p-1"
    >
      <span aria-hidden="true" data-testid="segmented-indicator" className={INDICATOR} />
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            className={`relative z-10 flex cursor-pointer items-center justify-center rounded-[9px] font-semibold transition-colors duration-200 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
              size === 'sm' ? 'min-h-8 px-3 text-sm' : 'min-h-10 px-4 text-sm'
            } ${checked ? 'text-on-brand' : 'text-mute hover:text-ink'}`}
          >
            <input
              {...nonCredentialInputProps}
              type="radio"
              className="sr-only"
              name={`${name}-${id}`}
              value={option.value}
              checked={checked}
              disabled={disabled}
              onChange={() => onChange(option.value)}
            />
            {option.label}
          </label>
        );
      })}
    </div>
  );
}

/** The sliding indicator and item look of the segmented control, shared with its menu form below. */
const INDICATOR =
  'pointer-events-none absolute inset-y-1 start-1 w-[calc((100%-0.5rem)/var(--seg-n))] translate-x-[calc(var(--seg-i)*100%)] rounded-[9px] bg-brand-gradient-strong shadow-card transition-[translate] duration-[260ms] ease-smooth rtl:translate-x-[calc(var(--seg-i)*-100%)]';

export function menuSegmentClasses(checked: boolean): string {
  return `relative z-10 flex min-h-8 cursor-pointer items-center justify-center rounded-[9px] px-2.5 text-[13px] font-semibold transition-colors duration-200 focus-visible:outline-offset-1 ${
    checked ? 'text-on-brand' : 'text-mute hover:text-ink'
  }`;
}

/**
 * The segmented control inside a menu (profile menu, design-system.md §7.3): a `group` of `menuitemradio`
 * items (ARIA menus only own menu items), with the same look and sliding indicator. The menu moves focus.
 * The items are given as children (buttons or links) styled with `menuSegmentClasses`.
 */
export function MenuSegmented({
  label,
  count,
  index,
  children,
  testId,
}: {
  label: string;
  count: number;
  /** Index of the checked item (−1: none). */
  index: number;
  children: ReactNode;
  testId?: string;
}) {
  const style = { '--seg-n': count, '--seg-i': Math.max(0, index) } as CSSProperties;
  return (
    <div
      role="group"
      aria-label={label}
      style={style}
      data-testid={testId}
      className="relative inline-grid auto-cols-fr grid-flow-col rounded-control border border-line bg-surface p-1"
    >
      {index >= 0 ? (
        <span aria-hidden="true" data-testid="segmented-indicator" className={INDICATOR} />
      ) : null}
      {children}
    </div>
  );
}
