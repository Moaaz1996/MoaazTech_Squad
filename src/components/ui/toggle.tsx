'use client';

import type { InputHTMLAttributes, ReactNode } from 'react';

import { nonCredentialInputProps } from '../form-fields';

/**
 * CR-011 toggle (design-system.md §8): a native checkbox with `role="switch"` for boolean settings, so it keeps
 * its form behaviour, keyboard (Space) and checked state; screen readers say "switch, on/off". The track turns to
 * the brand gradient when on; the knob slides (off under reduced motion).
 */
export function Toggle({
  label,
  hint,
  id,
  className = '',
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role'> & {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <div className={`flex items-start justify-between gap-4 ${className}`.trim()}>
      <span className="min-w-0">
        <label htmlFor={id} className="block font-medium">
          {label}
        </label>
        {hint ? (
          <span id={`${id}-hint`} className="mt-0.5 block text-xs text-mute">
            {hint}
          </span>
        ) : null}
      </span>
      <input
        {...nonCredentialInputProps}
        {...rest}
        id={id}
        type="checkbox"
        role="switch"
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={TOGGLE}
      />
    </div>
  );
}

/** The switch look on a native checkbox (also used where the label sits elsewhere). */
export const TOGGLE =
  "relative h-[26px] w-[46px] shrink-0 cursor-pointer appearance-none rounded-full bg-mute/45 transition-[background-color] duration-200 checked:bg-brand-gradient-strong disabled:cursor-not-allowed disabled:opacity-60 before:absolute before:top-[3px] before:start-[3px] before:size-5 before:rounded-full before:bg-surface before:shadow-card before:transition-[translate] before:duration-300 before:ease-spring before:content-[''] checked:before:translate-x-5 rtl:checked:before:-translate-x-5";
