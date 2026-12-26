import { NextIntlClientProvider } from 'next-intl';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import en from '../../../messages/en.json' with { type: 'json' };
import { Landing } from './landing';
import { sceneAt } from './motion';

// The links of the app need the router of Next.js; here only the address counts.
vi.mock('@/lib/i18n/navigation', () => ({
  Link: ({ children, href, className }: { children?: ReactNode; href: string; className?: string }) =>
    createElement('a', { href, className }, children),
  usePathname: () => '/',
}));

const html = (signUpOpen: boolean, contactEmail: string | null) =>
  renderToStaticMarkup(
    createElement(NextIntlClientProvider, {
      locale: 'en',
      messages: en,
      timeZone: 'Asia/Riyadh',
      children: createElement(Landing, { signUpOpen, contactEmail }),
    }),
  );

describe('US-159 TC-547 landing page', () => {
  it('EC-326 while the sign-up is open the main button starts it, and the contact address is shown', () => {
    const page = html(true, 'hello@example.test');
    expect(page).toContain('href="/sign-up"');
    expect(page).toContain(en.landing.cta);
    expect(page).toContain('mailto:hello@example.test');
  });

  it('EC-326 while the sign-up is closed the main button opens the sign-in; without an address there is no contact', () => {
    const page = html(false, null);
    expect(page).not.toContain('/sign-up');
    expect(page).not.toContain(en.landing.ctaNote);
    expect(page).toContain(en.landing.ctaClosed);
    expect(page).toContain('href="/sign-in"');
    expect(page).not.toContain('mailto:');
  });
});

describe('US-159 TC-552 a scene that plays by itself', () => {
  it('stands still, plays, stands still, goes back and starts again', () => {
    const scene = { lead: 1000, play: 4000, hold: 2000 };
    const at = (ms: number) => sceneAt(scene, ms);
    expect([0, 1000, 3000, 5000, 7000].map(at)).toEqual([0, 0, 0.5, 1, 1]);
    expect(at(7600)).toBeCloseTo(0.5);
    expect(at(8200)).toBe(0);
    expect(at(8200 + 3000)).toBe(0.5);
  });
});
