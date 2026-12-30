'use client';

import type { MotionChoice } from '@/lib/motion';
import type { UiTheme } from '@/lib/theme';

/** Movement is allowed: neither the device nor the person asked for less of it (CR-034, RULE-171). */
export const motionAllowed = () =>
  document.documentElement.dataset.movement !== 'off' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** CR-011 FR-100: applies a theme to the open page at once (CSS resolves `auto`; no reload, no inline script). */
export function applyTheme(theme: UiTheme): void {
  document.documentElement.dataset.theme = theme;
}

/**
 * CR-034 (FR-188): the theme a person chose opens as a circle from the control that was pressed. Browsers without view
 * transitions, and people who want less movement, get the new colours at once.
 */
export function revealTheme(theme: UiTheme): void {
  const root = document.documentElement;
  if (root.dataset.theme === theme) return;
  if (!motionAllowed() || typeof document.startViewTransition !== 'function') return applyTheme(theme);
  const from = document.activeElement?.closest('label') ?? document.activeElement;
  const box = from?.getBoundingClientRect();
  root.style.setProperty('--reveal-x', `${box?.width ? box.x + box.width / 2 : window.innerWidth / 2}px`);
  root.style.setProperty('--reveal-y', `${box?.width ? box.y + box.height / 2 : 0}px`);
  root.dataset.reveal = 'theme';
  const done = () => delete root.dataset.reveal;
  document.startViewTransition(() => applyTheme(theme)).finished.then(done, done);
}

export function applyMotion(motion: MotionChoice): void {
  document.documentElement.dataset.movement = motion;
}
