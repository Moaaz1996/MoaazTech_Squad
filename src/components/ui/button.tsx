import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** CR-011 design-system.md §8: primary (gradient), secondary (surface), ghost, danger; sizes XS/S/M; loading. */
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'danger-solid';
export type ButtonSize = 'xs' | 'sm' | 'md';

const BASE =
  'press inline-flex items-center justify-center gap-2 rounded-control font-semibold transition-[box-shadow,background-color,border-color,color] duration-200 disabled:cursor-not-allowed disabled:opacity-60';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'sheen bg-brand-gradient-strong text-on-brand shadow-card hover:shadow-pop',
  secondary: 'border border-line bg-surface text-ink hover:border-accent',
  ghost: 'bg-transparent text-accent hover:bg-accent-soft hover:text-accent-ink',
  danger: 'border border-err/50 bg-surface text-err hover:border-err hover:bg-err-bg',
  // The confirming button of a destructive dialog: the error colour with the surface colour as text (≥ 4.5:1).
  'danger-solid': 'bg-err text-surface shadow-card hover:shadow-pop',
};

const SIZES: Record<ButtonSize, string> = {
  xs: 'min-h-8 rounded-chip px-2.5 py-1 text-[13px]',
  sm: 'min-h-9 px-3 py-1.5 text-sm',
  md: 'min-h-11 px-4 py-2 text-base',
};

export function buttonClasses(variant: ButtonVariant = 'primary', size: ButtonSize = 'md'): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  type = 'button',
  disabled,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner, sets aria-busy and blocks presses; the label stays (it names the button). */
  loading?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`${buttonClasses(variant, size)} ${className}`.trim()}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
      ) : null}
      {children}
    </button>
  );
}
