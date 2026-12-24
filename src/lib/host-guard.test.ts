import { afterEach, describe, expect, it } from 'vitest';

import { clearedSessionCookie, SESSION_COOKIE, sessionCookie } from './cookies';
import { adminHomePath, hostConfigFromEnv, hostDecision, isStaffRoute, normaliseHost } from './host-guard';
import { jsonResponse, withApi } from './http';

const hosts = { appHost: 'app.example.test', adminHost: 'admin.example.test' };

describe('CR-020 C1 ADR-038 host guard (hostDecision)', () => {
  it('US-119 W-C1c every route is served while the two hosts are not configured (local, staging before cut-over)', () => {
    expect(hostDecision({}, 'anything.test', '/api/v1/me')).toBe('serve');
    expect(hostDecision({ appHost: hosts.appHost }, 'other.test', '/en/chat')).toBe('serve');
  });

  it('US-119 W-C1c customer routes are served on APP_HOST and answer 404 on ADMIN_HOST', () => {
    for (const path of [
      '/api/v1/me',
      '/api/v1/threads',
      '/en/chat',
      '/ar',
      '/api/v1/channels/telegram/webhook',
    ]) {
      expect(hostDecision(hosts, 'app.example.test', path), path).toBe('serve');
      expect(hostDecision(hosts, 'admin.example.test', path), path).toBe('not_found');
    }
  });

  it('US-119 W-C1c staff routes answer 404 on APP_HOST and are served on ADMIN_HOST', () => {
    for (const path of [
      '/admin',
      '/en/admin/accounts',
      '/ar/admin',
      '/api/v1/admin/accounts',
      '/api/v1/staff/x',
    ]) {
      expect(hostDecision(hosts, 'app.example.test', path), path).toBe('not_found');
      expect(hostDecision(hosts, 'admin.example.test', path), path).toBe('serve');
    }
  });

  it('US-119 W-C1c an unknown host, a preview host or an IP address answers 404', () => {
    for (const host of ['preview-abc.vercel.app', '203.0.113.7', '[::1]:3000', '', null]) {
      expect(hostDecision(hosts, host, '/api/v1/me'), String(host)).toBe('not_found');
    }
  });

  it('compares host names without port and case; staff paths are matched on segment boundaries', () => {
    expect(normaliseHost('App.Example.TEST:443')).toBe('app.example.test');
    expect(hostDecision(hosts, 'APP.example.test:3000', '/api/v1/me')).toBe('serve');
    expect(isStaffRoute('/administrator')).toBe(false);
    expect(isStaffRoute('/api/v1/administrators')).toBe(false);
    expect(isStaffRoute('/en/admin')).toBe(true);
    expect(hostConfigFromEnv({ APP_HOST: 'a.test', ADMIN_HOST: 'b.test' })).toEqual({
      appHost: 'a.test',
      adminHost: 'b.test',
      deployed: false,
    });
  });

  it('CR-020 C3 W-C3b the set-up link is a staff page; the word inside another path is not', () => {
    for (const path of ['/setup/abc', '/ar/setup/abc', '/en/setup'])
      expect(isStaffRoute(path), path).toBe(true);
    for (const path of ['/setups', '/en/settings/setup']) expect(isStaffRoute(path), path).toBe(false);
  });

  it('CR-020 C3 SEC-066 a deployment without the two hosts serves customers and has no portal', () => {
    for (const config of [
      { deployed: true },
      { appHost: 'a.test', deployed: true },
      { adminHost: 'b.test', deployed: true },
    ]) {
      expect(hostDecision(config, 'b.test', '/en/admin')).toBe('not_found');
      expect(hostDecision(config, 'b.test', '/api/v1/staff/accounts/x')).toBe('not_found');
      expect(hostDecision(config, 'a.test', '/en/tasks')).toBe('serve');
    }
    expect(hostDecision({ deployed: false }, 'localhost:3000', '/en/admin')).toBe('serve');
  });

  it('CR-020 C3 the bare address of the admin host opens the portal, never on another host', () => {
    const at = (path: string, host = 'admin.example.test') => adminHomePath(hosts, host, path);
    expect([at('/'), at('/ar'), at('/en/'), at('/en/admin')]).toEqual([
      '/admin',
      '/ar/admin',
      '/en/admin',
      null,
    ]);
    expect(at('/', 'app.example.test')).toBeNull();
    expect(adminHomePath({}, 'admin.example.test', '/')).toBeNull();
  });
});

describe('CR-020 C1 host guard in front of every API route (withApi)', () => {
  const saved = { app: process.env.APP_HOST, admin: process.env.ADMIN_HOST };
  afterEach(() => {
    process.env.APP_HOST = saved.app;
    process.env.ADMIN_HOST = saved.admin;
    if (saved.app === undefined) delete process.env.APP_HOST;
    if (saved.admin === undefined) delete process.env.ADMIN_HOST;
  });

  const handler = withApi('GET /test', async () => jsonResponse({ ok: true }));
  const request = (host: string, path: string) =>
    new Request(`https://${host}${path}`, { headers: { host } });

  it('US-119 W-C1c a customer endpoint answers 404 problem+json on the admin host, before the handler runs', async () => {
    process.env.APP_HOST = hosts.appHost;
    process.env.ADMIN_HOST = hosts.adminHost;
    const ok = await handler(request(hosts.appHost, '/api/v1/me'), {});
    expect(ok.status).toBe(200);
    const refused = await handler(request(hosts.adminHost, '/api/v1/me'), {});
    expect(refused.status).toBe(404);
    expect(refused.headers.get('content-type')).toBe('application/problem+json');
    expect(((await refused.json()) as { code: string }).code).toBe('NOT_FOUND');
    const staffOnApp = await handler(request(hosts.appHost, '/api/v1/admin/accounts'), {});
    expect(staffOnApp.status).toBe(404);
  });
});

describe('ADR-038 §2 session cookie stays host-only', () => {
  it('SEC-010 US-119 the session cookie is __Host- with Path=/ and never a Domain attribute', () => {
    for (const header of [sessionCookie('token'), clearedSessionCookie()]) {
      expect(header.startsWith(`${SESSION_COOKIE}=`)).toBe(true);
      expect(SESSION_COOKIE.startsWith('__Host-')).toBe(true);
      expect(header).toContain('Path=/');
      expect(header).toContain('Secure');
      expect(header.toLowerCase()).not.toContain('domain=');
    }
  });
});
