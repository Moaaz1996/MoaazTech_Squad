import { describe, expect, it } from 'vitest';

import { activeHref, NAV, sectionTabs } from './nav-items';

describe('side menu destinations (CR-011 FR-101)', () => {
  const shown = (pathname: string, isAdmin: boolean, organization: boolean) =>
    sectionTabs(pathname, { isAdmin, organization })?.shown.map((tab) => tab.href);

  it('US-169 FR-189 TC-566 nine entries; every former destination is an entry or a tab, each once', () => {
    expect(NAV.map((i) => i.href)).toEqual([
      '/',
      '/chat',
      '/my-day',
      '/meetings',
      '/reports',
      '/knowledge',
      '/agents',
      '/notifications',
      '/settings',
    ]);
    expect(shown('/reports', true, false)).toEqual(['/reports', '/scheduled-tasks', '/reports/settings']);
    expect(shown('/settings', true, true)).toEqual([
      '/settings',
      '/settings/ai',
      '/settings/members',
      '/settings/apps',
      '/settings/plan',
      '/usage',
      '/settings/activity',
      '/settings/privacy',
      '/trash',
    ]);
    expect(shown('/chat', true, true)).toBeUndefined();
  });

  it('US-108 RULE-107 TC-566 a member sees no tab of the owner and the admins; Members only in a team', () => {
    expect(shown('/trash', false, true)).toEqual([
      '/settings',
      '/settings/members',
      '/settings/apps',
      '/settings/privacy',
      '/trash',
    ]);
    expect(shown('/settings', true, false)).not.toContain('/settings/members');
  });

  it('US-169 TC-566 the tab of a page is the longest address', () => {
    const active = (pathname: string) => sectionTabs(pathname, { isAdmin: true, organization: true })?.active;
    expect(active('/settings/ai')).toBe('/settings/ai');
    expect(active('/settings')).toBe('/settings');
    expect(active('/usage')).toBe('/usage');
    expect(active('/reports/abc')).toBe('/reports');
  });

  it('FR-101 marks the longest matching destination as the current page', () => {
    expect(activeHref('/')).toBe('/');
    expect(activeHref('/chat')).toBe('/chat');
    expect(activeHref('/chat/123')).toBe('/chat');
    expect(activeHref('/settings')).toBe('/settings');
    expect(activeHref('/settings/privacy')).toBe('/settings');
    expect(activeHref('/settings/ai')).toBe('/settings');
    expect(activeHref('/usage')).toBe('/settings');
    expect(activeHref('/trash')).toBe('/settings');
    expect(activeHref('/scheduled-tasks')).toBe('/reports');
    expect(activeHref('/knowledge/suggestions')).toBe('/knowledge');
    expect(activeHref('/kb')).toBe('/knowledge');
    expect(activeHref('/documents/abc')).toBe('/knowledge');
    expect(activeHref('/chatter')).toBeUndefined();
    expect(activeHref('/unknown')).toBeUndefined();
  });
});
