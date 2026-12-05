'use client';

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * CR-011 tooltip (design-system.md §7.1, §8): shown on hover and on keyboard focus, beside the element on its
 * inline-end side, and hidden again with Esc (WCAG 1.4.13). It is drawn in `document.body` with fixed positioning,
 * so a scrolling menu cannot clip it. It is never the only source of a name: the element it wraps keeps its own
 * accessible name, so the tooltip is not linked with `aria-describedby` (no name read twice).
 */
export function Tooltip({
  label,
  enabled = true,
  children,
}: {
  label: string;
  /** Off: nothing is shown (for example while the side menu is expanded and the label is visible). */
  enabled?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<{ top: number; x: number; rtl: boolean } | null>(null);

  const show = useCallback(() => {
    const el = anchor.current?.firstElementChild ?? anchor.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const rtl = getComputedStyle(el).direction === 'rtl';
    setPosition({ top: rect.top + rect.height / 2, x: rtl ? rect.left - 12 : rect.right + 12, rtl });
  }, []);
  const hide = useCallback(() => setPosition(null), []);

  useEffect(() => {
    if (!position) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, true);
    };
  }, [position, hide]);

  return (
    <span
      ref={anchor}
      className="contents"
      onPointerEnter={enabled ? show : undefined}
      onPointerLeave={hide}
      onFocus={(event) => {
        if (enabled && (event.target as HTMLElement).matches(':focus-visible')) show();
      }}
      onBlur={hide}
    >
      {children}
      {enabled && position
        ? createPortal(
            <span
              id={id}
              role="tooltip"
              data-testid="tooltip"
              style={{ top: position.top, left: position.x }}
              className={`pointer-events-none fixed z-[60] -translate-y-1/2 animate-popover-in rounded-chip bg-ink px-2.5 py-1 text-[13px] font-medium whitespace-nowrap text-bg shadow-pop ${
                position.rtl ? '-translate-x-full' : ''
              }`}
            >
              {label}
            </span>,
            document.body,
          )
        : null}
    </span>
  );
}
