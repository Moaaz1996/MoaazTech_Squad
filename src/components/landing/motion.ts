'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
} from 'react';

/**
 * CR-029 (EC-324, design-system.md §11): movement is added by the browser only when the device does not ask for less of it.
 * The server renders the page without movement, so everything can be read without scripts.
 */
const LESS_MOTION = '(prefers-reduced-motion: reduce)';

function subscribe(changed: () => void): () => void {
  const query = window.matchMedia(LESS_MOTION);
  query.addEventListener('change', changed);
  return () => query.removeEventListener('change', changed);
}

export function useMotionAllowed(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => !window.matchMedia(LESS_MOTION).matches,
    () => false,
  );
}

export interface MotionState {
  /** Movement that follows the scroll, the pointer and presses. */
  motion: boolean;
  /** Movement that runs by itself; the visitor can stop it (WCAG 2.2.2). */
  running: boolean;
}

export const MotionContext = createContext<MotionState>({ motion: false, running: false });
export const useMotion = () => useContext(MotionContext);

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** Slow at both ends. */
export const smooth = (x: number) => x * x * (3 - 2 * x);
/** How far `value` has come from `from` to `to`, 0 to 1. */
export const between = (value: number, from: number, to: number) => clamp((value - from) / (to - from));

/** Calls `draw` with the way through a tall section, 0 (its top meets the screen) to 1 (its end does). */
export function useScrollProgress(
  section: RefObject<HTMLElement | null>,
  enabled: boolean,
  draw: (progress: number) => void,
): void {
  const latest = useRef(draw);
  useEffect(() => {
    latest.current = draw;
  });
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = section.current?.getBoundingClientRect();
      if (!box) return;
      latest.current(clamp(-box.top / Math.max(1, box.height - window.innerHeight)));
    };
    const ask = () => {
      frame ||= requestAnimationFrame(update);
    };
    ask();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
    };
  }, [enabled, section]);
}

/** Whether an element is on the screen, told to `changed`; for work that should rest when nobody sees it. */
export function useOnScreen(
  target: RefObject<HTMLElement | null>,
  enabled: boolean,
  changed: (visible: boolean) => void,
): void {
  const latest = useRef(changed);
  useEffect(() => {
    latest.current = changed;
  });
  useEffect(() => {
    if (!enabled || !target.current) return;
    const observer = new IntersectionObserver(([entry]) => latest.current(entry?.isIntersecting ?? false), {
      threshold: 0.15,
    });
    observer.observe(target.current);
    return () => observer.disconnect();
  }, [enabled, target]);
}

/** Lets an element that is still below the screen come in when it is reached. What is already visible stays as it is. */
export function useReveal<T extends HTMLElement>(): (element: T | null) => void {
  const { motion } = useMotion();
  return useCallback(
    (element: T | null) => {
      if (!element || !motion || element.dataset.reveal === 'in') return;
      if (element.getBoundingClientRect().top < window.innerHeight * 0.9) return;
      element.dataset.reveal = 'wait';
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry?.isIntersecting) return;
          element.dataset.reveal = 'in';
          observer.disconnect();
        },
        { rootMargin: '0px 0px -12% 0px' },
      );
      observer.observe(element);
      return () => {
        observer.disconnect();
        if (element.dataset.reveal === 'wait') delete element.dataset.reveal;
      };
    },
    [motion],
  );
}
