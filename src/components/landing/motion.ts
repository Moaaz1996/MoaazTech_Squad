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
    () => !window.matchMedia(LESS_MOTION).matches && document.documentElement.dataset.movement !== 'off',
    () => false,
  );
}

export interface MotionState {
  /** Movement that follows the pointer and presses, and texts that come in. */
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

/** The parts of a scene that plays by itself, in milliseconds. */
export interface Scene {
  /** The first picture stands still. */
  lead: number;
  play: number;
  /** The last picture stands still. */
  hold: number;
}
/** The way back to the first picture. */
const BACK_MS = 700;

/** How far a scene is, 0 to 1, after it has played for `ms`. It starts again after its end. */
export function sceneAt({ lead, play, hold }: Scene, ms: number): number {
  const now = ms % (lead + play + hold + BACK_MS);
  const end = lead + play + hold;
  return now < end ? between(now, lead, lead + play) : 1 - between(now, end, end + BACK_MS);
}

/** The way to a part that the visitor chose. */
const GLIDE_MS = 450;

/**
 * CR-031 (owner decision): a scene plays by itself while it stands in the middle of the screen; scrolling only moves the page.
 * It stops where it is when it leaves the middle or the visitor presses pause, and goes on from there.
 * The answer moves the scene to a place of its way, 0 to 1; there it rests for `restMs` and then goes on.
 */
export function useScene(
  section: RefObject<HTMLElement | null>,
  scene: Scene,
  draw: (progress: number) => void,
): (place: number, restMs?: number) => void {
  const { motion, running } = useMotion();
  const played = useRef(0);
  const latest = useRef(draw);
  const glide = useRef<((to: number, restMs: number) => void) | null>(null);
  useEffect(() => {
    latest.current = draw;
  });
  const { lead, play, hold } = scene;
  useEffect(() => {
    const target = section.current;
    if (!motion || !target) return;
    let frame = 0;
    let before = 0;
    let onScreen = false;
    let way: { from: number; to: number; done: number } | null = null;
    let rest = 0;
    const show = () => latest.current(sceneAt({ lead, play, hold }, played.current));
    const next = (time: number) => {
      // A tab that was in the background does not jump ahead.
      const passed = Math.min(100, before ? time - before : 0);
      before = time;
      if (way) {
        way.done = Math.min(1, way.done + passed / GLIDE_MS);
        latest.current(way.from + (way.to - way.from) * smooth(way.done));
        if (way.done === 1) {
          played.current = lead + way.to * play;
          way = null;
        }
      } else if (rest > 0) {
        rest -= passed;
      } else {
        played.current += passed;
        show();
      }
      frame = way || (onScreen && running) ? requestAnimationFrame(next) : 0;
    };
    const start = () => {
      if (frame) return;
      before = 0;
      frame = requestAnimationFrame(next);
    };
    glide.current = (to, restMs) => {
      rest = restMs;
      way = { from: sceneAt({ lead, play, hold }, played.current), to, done: 0 };
      start();
    };
    show();
    window.addEventListener('resize', show);
    const observer = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry?.isIntersecting ?? false;
        if (onScreen && running) start();
      },
      { rootMargin: '-35% 0px -35% 0px' },
    );
    observer.observe(target);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', show);
      observer.disconnect();
      glide.current = null;
    };
  }, [motion, running, section, lead, play, hold]);
  return useCallback((place, restMs = 0) => glide.current?.(place, restMs), []);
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
