'use client';

import { useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

import { Button } from './button';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** The focusable elements of a container, in tab order (exported for the unit test). */
export function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.closest('[inert]') && el.getClientRects().length > 0,
  );
}

/**
 * Where Tab goes inside a trap: from the last element forwards to the first, from the first backwards to the
 * last; `null` when the browser's own order stays inside (exported for the unit test).
 */
export function wrapTarget<T>(items: T[], current: T | null, backwards: boolean): T | null {
  const first = items[0];
  const last = items[items.length - 1];
  if (first === undefined || last === undefined) return null;
  const index = current === null ? -1 : items.indexOf(current);
  if (index === -1) return backwards ? last : first;
  if (backwards && index === 0) return last;
  if (!backwards && index === items.length - 1) return first;
  return null;
}

/**
 * CR-011 dialog (design-system.md §8): a native modal `<dialog>` (the page behind is inert), with its own focus
 * trap so Tab and Shift+Tab wrap inside it, Esc to cancel, and focus returned to the element that opened it.
 * Panel radius 20 px, theme elevation, 180 ms entrance (off under reduced motion).
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  initialFocus,
  testId,
  role,
}: {
  open: boolean;
  /** Esc, the close button or a footer action. */
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  /** A CSS selector inside the dialog to focus first (default: the first focusable element). */
  initialFocus?: string;
  testId?: string;
  /** `alertdialog` for confirmations of destructive actions. */
  role?: 'dialog' | 'alertdialog';
}) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      const target =
        (initialFocus ? dialog.querySelector<HTMLElement>(initialFocus) : null) ?? focusableIn(dialog)[0];
      target?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, initialFocus]);

  // Focus goes back to the opener when the dialog closes (or unmounts while open).
  useEffect(() => {
    if (open) return;
    const back = opener.current;
    opener.current = null;
    if (back && back.isConnected) back.focus();
  }, [open]);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Tab' || !ref.current) return;
    const items = focusableIn(ref.current);
    const current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const target = wrapTarget(items, current, event.shiftKey);
    if (target) {
      event.preventDefault();
      target.focus();
    }
  }, []);

  const widths = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-xl' } as const;
  return (
    <dialog
      ref={ref}
      role={role === 'alertdialog' ? 'alertdialog' : undefined}
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-desc` : undefined}
      aria-modal="true"
      data-testid={testId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={onKeyDown}
      className={`m-auto w-[calc(100%-2rem)] ${widths[size]} rounded-panel border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-scrim open:animate-popover-in`}
    >
      {open ? (
        <div className="p-5 sm:p-6">
          <h2 id={`${id}-title`} className="text-lg font-semibold">
            {title}
          </h2>
          {description ? (
            <div id={`${id}-desc`} className="mt-2 text-sm text-mute">
              {description}
            </div>
          ) : null}
          {children ? <div className="mt-4">{children}</div> : null}
          {footer ? <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}

export interface ConfirmOptions {
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` for destructive actions (red button, Cancel focused first). */
  tone?: 'danger' | 'primary';
}

/**
 * CR-011 confirm dialog: replaces `window.confirm` for destructive actions with the same single confirmation
 * step. Esc and Cancel resolve `false` and nothing happens; the action runs only on the confirm button.
 */
export function ConfirmDialog({
  options,
  onResult,
}: {
  options: ConfirmOptions | null;
  onResult: (confirmed: boolean) => void;
}) {
  const t = useTranslations('ui');
  const danger = (options?.tone ?? 'danger') === 'danger';
  return (
    <Dialog
      open={options !== null}
      onClose={() => onResult(false)}
      title={options?.title ?? ''}
      description={options?.description}
      size="sm"
      role="alertdialog"
      testId="confirm-dialog"
      initialFocus={danger ? '[data-confirm-cancel]' : '[data-confirm-ok]'}
      footer={
        <>
          <Button variant="secondary" data-confirm-cancel="" onClick={() => onResult(false)}>
            {options?.cancelLabel ?? t('cancel')}
          </Button>
          <Button
            variant={danger ? 'danger-solid' : 'primary'}
            data-confirm-ok=""
            onClick={() => onResult(true)}
          >
            {options?.confirmLabel ?? ''}
          </Button>
        </>
      }
    />
  );
}

/**
 * `const [confirm, confirmElement] = useConfirm();` then `if (!(await confirm({ … }))) return;` and render
 * `confirmElement` once in the component.
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((value: boolean) => void) | null>(null);
  const confirm = useCallback(
    (next: ConfirmOptions) =>
      new Promise<boolean>((resolve) => {
        resolver.current?.(false);
        resolver.current = resolve;
        setOptions(next);
      }),
    [],
  );
  const element = (
    <ConfirmDialog
      options={options}
      onResult={(value) => {
        setOptions(null);
        resolver.current?.(value);
        resolver.current = null;
      }}
    />
  );
  return [confirm, element];
}
