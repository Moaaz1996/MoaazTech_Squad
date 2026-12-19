import { NextRequest, NextResponse } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import proxy from './proxy';

// Locale routing is next-intl's (tested there); here only the host guard in front of it matters.
vi.mock('next-intl/middleware', () => ({ default: () => () => NextResponse.next() }));

/** CR-020 C1 (ADR-038 §1, W-C1c): the page proxy applies the host guard before locale routing. */
describe('CR-020 C1 host guard in front of every page (proxy)', () => {
  const saved = { app: process.env.APP_HOST, admin: process.env.ADMIN_HOST };
  afterEach(() => {
    process.env.APP_HOST = saved.app;
    process.env.ADMIN_HOST = saved.admin;
    if (saved.app === undefined) delete process.env.APP_HOST;
    if (saved.admin === undefined) delete process.env.ADMIN_HOST;
  });

  const page = (host: string, path: string) =>
    new NextRequest(`https://${host}${path}`, { headers: { host, 'accept-language': 'en' } });

  it('US-119 W-C1c customer pages answer 404 on the admin host, unknown and preview hosts', () => {
    process.env.APP_HOST = 'app.example.test';
    process.env.ADMIN_HOST = 'admin.example.test';
    expect(proxy(page('app.example.test', '/en/sign-in')).status).not.toBe(404);
    for (const host of ['admin.example.test', 'project-git-x.vercel.app', '198.51.100.4']) {
      const res = proxy(page(host, '/en/sign-in'));
      expect(res.status, host).toBe(404);
      expect(res.headers.get('cache-control')).toBe('no-store');
    }
  });

  it('US-119 W-C1c admin pages answer 404 on the customer host', () => {
    process.env.APP_HOST = 'app.example.test';
    process.env.ADMIN_HOST = 'admin.example.test';
    expect(proxy(page('app.example.test', '/en/admin')).status).toBe(404);
    expect(proxy(page('app.example.test', '/admin/accounts')).status).toBe(404);
  });

  it('US-119 every page is served as before while the two hosts are not configured', () => {
    delete process.env.APP_HOST;
    delete process.env.ADMIN_HOST;
    expect(proxy(page('localhost:3000', '/en/sign-in')).status).not.toBe(404);
  });
});
