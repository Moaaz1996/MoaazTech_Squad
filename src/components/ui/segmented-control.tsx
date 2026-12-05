'use client';

import { useId, type CSSProperties } from 'react';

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
      <span
        aria-hidden="true"
        data-testid="segmented-indicator"
        className="pointer-events-none absolute inset-y-1 start-1 w-[calc((100%-0.5rem)/var(--seg-n))] translate-x-[calc(var(--seg-i)*100%)] rounded-[9px] bg-brand-gradient-strong shadow-card transition-[translate] duration-[260ms] ease-smooth rtl:translate-x-[calc(var(--seg-i)*-100%)]"
      />
      {options.map((option) => {
        const checked = option.value === value;
        return (
          <label
            key={option.value}
            className={`relative z-10 flex cursor-pointer items-center justify-center rounded-[9px] font-semibold transition-colors duration-200 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
              size === 'sm' ? 'min-h-8 px-3 text-sm' : 'min-h-10 px-4 text-sm'
            } ${checked ? 'text-white' : 'text-mute hover:text-ink'}`}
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
