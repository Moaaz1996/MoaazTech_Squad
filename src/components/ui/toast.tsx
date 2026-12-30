'use client';

import { useTranslations } from 'next-intl';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { usePathname } from '@/lib/i18n/navigation';

import { Icon } from './icons';

/** How long a toast stays (it waits while the pointer or focus is on it). */
export const TOAST_MS = 6000;

export interface ToastItem {
  id: number;
  text: ReactNode;
  tone: 'ok' | 'info' | 'error';
  /** CR-012 (design-system.md §8.1): the toast offers Undo. */
  undo?: boolean;
}

type Show = (text: ReactNode, tone?: ToastItem['tone']) => void;

/**
 * CR-012 Undo (FR-104, RULE-079, ADR-021). Move to Trash passes only `onUndo` (it restores the item). A permanent
 * delete also passes `commit`: the item is hidden at once (`pendingKey`) and the request is sent only when the toast
 * closes for any reason but Undo (6 s, the close button, Esc, a newer toast), or at once with `keepalive` when the
 * page is left or hidden. `commit` resolves `true` when the item was deleted, else `false` or the error message.
 */
export interface UndoOptions {
  text: ReactNode;
  onUndo: () => void | Promise<void>;
  commit?: (keepalive: boolean) => Promise<boolean | string>;
  /** The item hidden while its delete is pending (e.g. `agent:<id>`). */
  pendingKey?: string;
  /**
   * The page (path without the language) the owner may open without sending the delete at once: the agent's page
   * goes back to the agent list as part of the delete.
   */
  stayOn?: string;
  /** Element focused after Undo; the page heading when missing (design-system.md §8.1). */
  focusId?: string;
}

interface UndoApi {
  undo: (options: UndoOptions) => void;
  pending: ReadonlySet<string>;
}

type CloseReason = 'timeout' | 'dismiss' | 'replaced' | 'leave' | 'undo';

const ToastContext = createContext<Show | null>(null);
const UndoContext = createContext<UndoApi | null>(null);

/** Focuses the element after Undo, or the page heading (made focusable for this). */
function focusAfterUndo(id: string | undefined) {
  const target =
    (id ? document.getElementById(id) : null) ??
    document.querySelector<HTMLElement>('main h1, main h2, main [role="heading"]');
  if (!target) return;
  if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus();
}

/**
 * CR-011 toast (design-system.md §5, §8): save confirmations slide up and fade at the bottom of the screen and
 * leave after a few seconds. A polite live region is always in the page, so screen readers announce each message,
 * which is a `role="status"` element while shown; only the latest message is shown. Hover or focus keeps it; Esc or the
 * close button dismisses it. Errors stay next to the form (`role="alert"`), not in a toast, except a delayed delete
 * that failed (ADR-021), whose screen may be gone.
 *
 * CR-012 (§8.1, ADR-021): one optional Undo button; one Undo at a time (a newer toast closes the previous one and
 * sends its pending delete); a pending delete is sent at once when the owner opens another page or the page is
 * hidden or closed (`pagehide`, `visibilitychange`).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('ui');
  const pathname = usePathname();
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [paused, setPaused] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  const counter = useRef(0);
  const undoRef = useRef<(UndoOptions & { toastId: number }) | null>(null);
  const toastRef = useRef<ToastItem | null>(null);

  const open = useCallback((item: Omit<ToastItem, 'id'>) => {
    counter.current += 1;
    const next = { ...item, id: counter.current };
    toastRef.current = next;
    setToast(next);
    return next.id;
  }, []);

  const unhide = useCallback((key: string | undefined) => {
    if (key === undefined) return;
    setPending((set) => {
      const next = new Set(set);
      next.delete(key);
      return next;
    });
  }, []);

  /** Closes the Undo of the current toast: undoes it, or sends its pending delete. */
  const settle = useCallback(
    (reason: CloseReason) => {
      const current = undoRef.current;
      undoRef.current = null;
      if (!current) return;
      if (reason === 'undo') {
        unhide(current.pendingKey);
        void Promise.resolve(current.onUndo()).then(() => focusAfterUndo(current.focusId));
        return;
      }
      if (!current.commit) return;
      // The item stays hidden once deleted; a failed send deletes nothing and shows it again (EC-081).
      current
        .commit(reason === 'leave')
        .catch(() => false)
        .then((outcome) => {
          if (outcome === true) return;
          unhide(current.pendingKey);
          const why = typeof outcome === 'string' && outcome ? `${outcome} ` : '';
          open({ text: `${why}${t('undoSendFailed')}`, tone: 'error' });
        });
    },
    [open, t, unhide],
  );

  const close = useCallback(
    (reason: CloseReason, id?: number) => {
      if (id !== undefined && toastRef.current?.id !== id) return;
      toastRef.current = null;
      setToast(null);
      setPaused(false);
      settle(reason);
    },
    [settle],
  );

  const show = useCallback<Show>(
    (text, tone = 'ok') => {
      settle('replaced'); // EC-082: a newer message closes the previous Undo
      open({ text, tone });
    },
    [open, settle],
  );

  const undo = useCallback(
    (options: UndoOptions) => {
      settle('replaced');
      const key = options.pendingKey;
      if (key !== undefined) setPending((set) => new Set(set).add(key));
      const id = open({ text: options.text, tone: 'ok', undo: true });
      undoRef.current = { ...options, toastId: id };
    },
    [open, settle],
  );

  // The timer restarts only when the message or the pause changes (never on an unrelated render).
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    if (!toast || paused) return;
    const timer = setTimeout(() => closeRef.current('timeout', toast.id), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, paused]);

  useEffect(() => {
    if (!toast) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close('dismiss', toast.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toast, close]);

  // ADR-021 / EC-081: leaving or hiding the page sends a pending delete at once (keep-alive request).
  useEffect(() => {
    const leave = () => {
      if (undoRef.current?.commit) close('leave');
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    window.addEventListener('pagehide', leave);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', leave);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [close]);

  // Opening another page in the app also sends it at once, except the page the delete itself goes to.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    const current = undoRef.current;
    if (current?.commit && current.stayOn !== pathname) close('leave');
  }, [pathname, close]);

  const undoApi = useMemo<UndoApi>(() => ({ undo, pending }), [undo, pending]);

  return (
    <ToastContext.Provider value={show}>
      <UndoContext.Provider value={undoApi}>
        {children}
        <div
          className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+var(--bar,0px))] z-[80] flex justify-center px-4"
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <div
            data-testid="toast"
            data-open={toast ? 'true' : undefined}
            className={`flex max-w-md items-center gap-3 rounded-[14px] bg-ink py-2.5 ps-3 pe-2 text-sm text-bg shadow-pop ${
              toast ? 'pointer-events-auto animate-toast-in' : 'opacity-0'
            }`}
          >
            {toast ? (
              <span
                aria-hidden="true"
                className={`grid size-6 shrink-0 place-items-center rounded-full text-bg ${
                  toast.tone === 'ok' ? 'bg-ok' : toast.tone === 'error' ? 'bg-err' : 'bg-info'
                }`}
              >
                <Icon
                  name={toast.tone === 'ok' ? 'check' : toast.tone === 'error' ? 'alert' : 'info'}
                  size={14}
                  strokeWidth={2.4}
                />
              </span>
            ) : null}
            {/* The live region stays in the page, so every message is announced; the message itself is a status. */}
            <span aria-live="polite" aria-atomic="true" className="min-w-0 break-words">
              {toast ? <span role={toast.tone === 'error' ? 'alert' : 'status'}>{toast.text}</span> : null}
            </span>
            {toast?.undo ? (
              <button
                type="button"
                data-testid="toast-undo"
                onClick={() => close('undo', toast.id)}
                className="shrink-0 rounded-chip border border-bg/40 px-3 py-1 font-semibold text-bg hover:bg-bg/15"
              >
                {t('undo')}
              </button>
            ) : null}
            {toast ? (
              <button
                type="button"
                onClick={() => close('dismiss', toast.id)}
                aria-label={t('dismiss')}
                className="grid size-8 shrink-0 place-items-center rounded-chip text-bg/80 hover:text-bg"
              >
                <Icon name="close" size={16} />
              </button>
            ) : null}
          </div>
        </div>
      </UndoContext.Provider>
    </ToastContext.Provider>
  );
}

/** Shows a save confirmation as a toast. Outside the signed-in shell it does nothing. */
export function useToast(): Show {
  return useContext(ToastContext) ?? noop;
}

const NO_PENDING: ReadonlySet<string> = new Set();

/** CR-012: shows a toast with Undo (ADR-021). Outside the signed-in shell a delete is sent at once. */
export function useUndo(): (options: UndoOptions) => void {
  return useContext(UndoContext)?.undo ?? sendNow;
}

/** CR-012: the items whose permanent delete is pending or done (hidden from their lists). */
export function usePendingDeletes(): ReadonlySet<string> {
  return useContext(UndoContext)?.pending ?? NO_PENDING;
}

function noop() {}

function sendNow(options: UndoOptions) {
  void options.commit?.(false);
}

/**
 * The message line of a form or screen: a success goes to the toast (and clears the line), an error stays next
 * to the form as a `role="alert"` line (FormMessage).
 */
export function useFormMessage<M extends { kind: 'error' | 'success'; text: string }>(): [
  M | null,
  (message: M | null) => void,
] {
  const toast = useToast();
  const [message, setInline] = useState<M | null>(null);
  const setMessage = useCallback(
    (next: M | null) => {
      if (next?.kind === 'success') {
        setInline(null);
        toast(next.text);
      } else setInline(next);
    },
    [toast],
  );
  return [message, setMessage];
}
