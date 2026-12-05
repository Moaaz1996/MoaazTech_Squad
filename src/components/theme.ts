'use client';

import type { UiTheme } from '@/lib/theme';

/** CR-011 FR-100: applies a theme to the open page at once (CSS resolves `auto`; no reload, no inline script). */
export function applyTheme(theme: UiTheme): void {
  document.documentElement.dataset.theme = theme;
}
