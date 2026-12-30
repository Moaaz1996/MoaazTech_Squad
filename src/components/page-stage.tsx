'use client';

import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

import { usePathname } from '@/lib/i18n/navigation';

/** CR-034 (FR-188): the parts of a page come in one after the other when another page opens (styles/motion.css). */
export function PageStage({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [page, setPage] = useState({ pathname, step: 0 });
  if (page.pathname !== pathname) setPage({ pathname, step: 1 - page.step });
  const stage = useRef<HTMLDivElement>(null);
  useCardLight(stage);
  return (
    <div ref={stage} className="stage" data-step={page.step}>
      {children}
    </div>
  );
}

/** A soft light on the card under the mouse, and a border in the colour of the theme. Touch and pen have none. */
function useCardLight(area: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    let lit: HTMLElement | null = null;
    const show = (card: HTMLElement | null) => {
      if (lit !== card) delete lit?.dataset.lit;
      lit = card;
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const card = (event.target as Element).closest<HTMLElement>('.card-lit');
      show(card);
      if (!card) return;
      const box = card.getBoundingClientRect();
      card.style.setProperty('--lit-x', `${event.clientX - box.left}px`);
      card.style.setProperty('--lit-y', `${event.clientY - box.top}px`);
      card.dataset.lit = '';
    };
    const leave = () => show(null);
    element.addEventListener('pointermove', move, { passive: true });
    element.addEventListener('pointerleave', leave);
    return () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerleave', leave);
      leave();
    };
  }, [area]);
}
