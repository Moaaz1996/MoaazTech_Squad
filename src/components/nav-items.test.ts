import { describe, expect, it } from 'vitest';

import { activeHref, NAV } from './nav-items';

describe('side menu destinations (CR-011 FR-101)', () => {
  it('FR-101 keeps every destination of the former header, each once', () => {
    expect(NAV.map((i) => i.href)).toEqual([
      '/',
      '/chat',
      '/coordinator',
      '/reports',
      '/scheduled-tasks',
      '/meetings',
      '/knowledge',
      '/agents',
      '/usage',
      '/trash',
      '/notifications',
      '/settings',
      '/settings/ai',
    ]);
  });

  it('US-108 RULE-107 shows usage and AI connections to the owner and the admins only', () => {
    expect(NAV.filter((i) => i.adminOnly).map((i) => i.href)).toEqual(['/usage', '/settings/ai']);
  });

  it('FR-101 marks the longest matching destination as the current page', () => {
    expect(activeHref('/')).toBe('/');
    expect(activeHref('/chat')).toBe('/chat');
    expect(activeHref('/chat/123')).toBe('/chat');
    expect(activeHref('/settings')).toBe('/settings');
    expect(activeHref('/settings/privacy')).toBe('/settings');
    expect(activeHref('/settings/ai')).toBe('/settings/ai');
    expect(activeHref('/knowledge/suggestions')).toBe('/knowledge');
    expect(activeHref('/kb')).toBe('/knowledge');
    expect(activeHref('/documents/abc')).toBe('/knowledge');
    expect(activeHref('/chatter')).toBeUndefined();
    expect(activeHref('/unknown')).toBeUndefined();
  });
});
