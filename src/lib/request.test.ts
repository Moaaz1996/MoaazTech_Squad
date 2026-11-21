import { describe, expect, it } from 'vitest';

import { clearedSessionCookie, sessionCookie } from './cookies';
import { assertCsrf } from './csrf';
import { appOrigin, clientIp, readCookie, userAgent } from './request';

const req = (headers: Record<string, string>, method = 'GET', url = 'https://app.test/api/v1/x') =>
  new Request(url, { method, headers });

describe('request helpers', () => {
  it('reads the client IP from proxy headers', () => {
    expect(clientIp(req({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }))).toBe('203.0.113.5');
    expect(clientIp(req({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2');
    expect(clientIp(req({}))).toBe('unknown');
  });

  it('truncates the user agent to 120 characters', () => {
    expect(userAgent(req({ 'user-agent': 'x'.repeat(200) }))).toHaveLength(120);
    expect(userAgent(req({}))).toBeNull();
  });

  it('reads cookies, including encoded and malformed values', () => {
    const r = req({ cookie: 'a=1; msq_session=tok%20en; broken; b==x; c=%E0%A4%A' });
    expect(readCookie(r, 'msq_session')).toBe('tok en');
    expect(readCookie(r, 'b')).toBe('=x');
    expect(readCookie(r, 'c')).toBe('%E0%A4%A');
    expect(readCookie(r, 'missing')).toBeUndefined();
    expect(readCookie(req({}), 'a')).toBeUndefined();
  });

  it('uses the configured app origin, else the request origin', () => {
    expect(appOrigin(req({}), 'https://msq.example/path')).toBe('https://msq.example');
    expect(appOrigin(req({}), undefined)).toBe('https://app.test');
  });
});

describe('CSRF check (ADR-004)', () => {
  it('lets safe methods through', () => {
    expect(() => assertCsrf(req({}, 'GET'), 'https://app.test')).not.toThrow();
  });

  it('requires the msq header and a matching Origin on state-changing methods', () => {
    const ok = req({ 'x-requested-with': 'msq', origin: 'https://app.test' }, 'POST');
    expect(() => assertCsrf(ok, 'https://app.test')).not.toThrow();
    const cases: Record<string, string>[] = [
      { origin: 'https://app.test' },
      { 'x-requested-with': 'msq' },
      { 'x-requested-with': 'other', origin: 'https://app.test' },
      { 'x-requested-with': 'msq', origin: 'https://evil.test' },
    ];
    for (const headers of cases) {
      expect(() => assertCsrf(req(headers, 'DELETE'), 'https://app.test')).toThrowError(
        expect.objectContaining({ code: 'CSRF_CHECK_FAILED' }),
      );
    }
  });
});

describe('session cookie', () => {
  it('is HttpOnly, Secure and SameSite=Lax; clearing expires it', () => {
    expect(sessionCookie('abc')).toBe('msq_session=abc; Path=/; HttpOnly; Secure; SameSite=Lax');
    expect(clearedSessionCookie()).toContain('Max-Age=0');
  });
});
