import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SIDEBAR_STATE,
  parseSidebarState,
  serializeSidebarCookie,
  SIDEBAR_COOKIE,
  SIDEBAR_COOKIE_MAX_AGE,
} from './sidebar';

describe('side menu cookie (CR-011 FR-101)', () => {
  it('FR-101 TC-247 reads collapsed and expanded; anything else is the default (expanded)', () => {
    expect(SIDEBAR_COOKIE).toBe('msq_sidebar');
    expect(DEFAULT_SIDEBAR_STATE).toBe('expanded');
    expect(parseSidebarState('collapsed')).toBe('collapsed');
    expect(parseSidebarState('expanded')).toBe('expanded');
    for (const value of [undefined, null, '', 'Collapsed', 'true', 'collapsed ', 'open']) {
      expect(parseSidebarState(value)).toBe('expanded');
    }
  });

  it('FR-101 TC-247 writes a one-year, site-wide, SameSite=Lax cookie that the browser can set', () => {
    expect(SIDEBAR_COOKIE_MAX_AGE).toBe(31_536_000);
    expect(serializeSidebarCookie('collapsed')).toBe(
      'msq_sidebar=collapsed; Path=/; Max-Age=31536000; SameSite=Lax',
    );
    expect(serializeSidebarCookie('expanded', { secure: true })).toBe(
      'msq_sidebar=expanded; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
    );
    expect(serializeSidebarCookie('collapsed')).not.toMatch(/HttpOnly/i);
  });

  it('FR-101 never writes an unknown value', () => {
    expect(serializeSidebarCookie('bad' as never)).toMatch(/^msq_sidebar=expanded;/);
  });

  it('FR-101 round-trips through the value the server reads', () => {
    for (const state of ['collapsed', 'expanded'] as const) {
      const value = /^msq_sidebar=([^;]*)/.exec(serializeSidebarCookie(state))?.[1];
      expect(parseSidebarState(value)).toBe(state);
    }
  });
});
