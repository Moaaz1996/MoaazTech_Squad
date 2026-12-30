'use client';

import { useCallback, useSyncExternalStore } from 'react';

import { parseMotion, serializeMotionCookie, type MotionChoice } from '@/lib/motion';

import { applyMotion } from './theme';

const CHANGED = 'msq:motion';

function subscribe(changed: () => void) {
  window.addEventListener(CHANGED, changed);
  return () => window.removeEventListener(CHANGED, changed);
}

/** CR-034 (FR-188, RULE-171): movement on or off on this device; every control on the page follows. */
export function useMotionChoice(): [MotionChoice, (next: MotionChoice) => void] {
  const motion = useSyncExternalStore(
    subscribe,
    () => parseMotion(document.documentElement.dataset.movement),
    () => null,
  );
  const choose = useCallback((next: MotionChoice) => {
    applyMotion(next);
    document.cookie = serializeMotionCookie(next, { secure: window.location.protocol === 'https:' });
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return [motion ?? 'on', choose];
}
