'use client';

import { useEffect } from 'react';

import type { UiTheme } from '@/lib/theme';

import { applyTheme } from './theme';

/**
 * CR-011 FR-100: the root layout renders `<html data-theme>` on a full page load. A client navigation keeps the
 * root layout (for example right after signing in or out), so the signed-in shell and the sign-in page bring the
 * theme that belongs to them.
 */
export function ThemeSync({ theme }: { theme: UiTheme }) {
  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  return null;
}
