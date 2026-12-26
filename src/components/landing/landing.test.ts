import { NextIntlClientProvider } from 'next-intl';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import en from '../../../messages/en.json' with { type: 'json' };
import { Landing } from './landing';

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
