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

import { Icon } from './icons';

/** How long a toast stays (it waits while the pointer or focus is on it). */
export const TOAST_MS = 6000;

export interface ToastItem {
  id: number;
  text: ReactNode;
  tone: 'ok' | 'info';
}

type Show = (text: ReactNode, tone?: ToastItem['tone']) => void;

const ToastContext = createContext<Show | null>(null);

/**
 * CR-011 toast (design-system.md §5, §8): save confirmations slide up and fade at the bottom of the screen and
 * leave after a few seconds. A polite live region is always in the page, so screen readers announce each message,
 * which is a `role="status"` element while shown; only the latest message is shown. Hover or focus keeps it; Esc or the
 * close button dismisses it. Errors stay next to the form (`role="alert"`), not in a toast.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTranslations('ui');
  const [toast, setToast] = useState<ToastItem | null>(null);
  const [paused, setPaused] = useState(false);
  const counter = useRef(0);

  const show = useCallback<Show>((text, tone = 'ok') => {
    counter.current += 1;
    setToast({ id: counter.current, text, tone });
  }, []);

  useEffect(() => {
    if (!toast || paused) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast, paused]);

  useEffect(() => {
    if (!toast) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setToast(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toast]);

  const value = useMemo(() => show, [show]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-4 z-[80] flex justify-center px-4"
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
                toast.tone === 'ok' ? 'bg-ok' : 'bg-info'
              }`}
            >
              <Icon name={toast.tone === 'ok' ? 'check' : 'info'} size={14} strokeWidth={2.4} />
            </span>
          ) : null}
          {/* The live region stays in the page, so every message is announced; the message itself is a status. */}
          <span aria-live="polite" aria-atomic="true" className="min-w-0 break-words">
            {toast ? <span role="status">{toast.text}</span> : null}
          </span>
          {toast ? (
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label={t('dismiss')}
              className="grid size-8 shrink-0 place-items-center rounded-chip text-bg/80 hover:text-bg"
            >
              <Icon name="close" size={16} />
            </button>
          ) : null}
        </div>
      </div>
    </ToastContext.Provider>
  );
}

/** Shows a save confirmation as a toast. Outside the signed-in shell it does nothing. */
export function useToast(): Show {
  return useContext(ToastContext) ?? noop;
}

function noop() {}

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
