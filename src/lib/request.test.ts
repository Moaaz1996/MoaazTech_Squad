import { describe, expect, it } from 'vitest';

import { clearedSessionCookie, sessionCookie } from './cookies';
import { assertCsrf } from './csrf';
import { appOrigin, clientIp, readCookie, readTextCapped, userAgent } from './request';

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
  it('US-001 TC-205 TD-059 is __Host- prefixed, HttpOnly, Secure, SameSite=Lax, Path=/ and has no Domain', () => {
    expect(sessionCookie('abc')).toBe('__Host-msq_session=abc; Path=/; HttpOnly; Secure; SameSite=Lax');
    expect(sessionCookie('abc')).not.toMatch(/domain=/i);
    expect(clearedSessionCookie()).toBe(
      '__Host-msq_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0',
    );
  });
});

describe('readTextCapped (SEC-003, TD-052)', () => {
  const streamed = (chunks: string[], onPull?: () => void) =>
    new Request('https://app.test/x', {
      method: 'POST',
      body: new ReadableStream<Uint8Array>({
        pull(controller) {
          onPull?.();
          const next = chunks.shift();
          if (next === undefined) controller.close();
          else controller.enqueue(new TextEncoder().encode(next));
        },
      }),
      duplex: 'half',
    } as RequestInit);

  it('reads a body within the cap, including multi-byte text split across chunks', async () => {
    const arabic = new TextEncoder().encode('مرحبا');
    const req = new Request('https://app.test/x', {
      method: 'POST',
      body: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(arabic.slice(0, 3));
          controller.enqueue(arabic.slice(3));
          controller.close();
        },
      }),
      duplex: 'half',
    } as RequestInit);
    expect(await readTextCapped(req, 64)).toBe('مرحبا');
    expect(
      await readTextCapped(new Request('https://app.test/x', { method: 'POST', body: '{"a":1}' }), 7),
    ).toBe('{"a":1}');
    expect(await readTextCapped(new Request('https://app.test/x'), 10)).toBe('');
  });

  it('refuses a declared length over the cap without reading the body', async () => {
    const declared = new Request('https://app.test/x', {
      method: 'POST',
      body: 'x'.repeat(1000),
      headers: { 'content-length': '1000' },
    });
    expect(await readTextCapped(declared, 100)).toBeNull();
    expect(declared.bodyUsed).toBe(false);
  });

  it('stops reading as soon as a streamed body without a length passes the cap', async () => {
    let pulls = 0;
    const chunks = Array.from({ length: 1000 }, () => 'y'.repeat(1024));
    expect(
      await readTextCapped(
        streamed(chunks, () => (pulls += 1)),
        4096,
      ),
    ).toBeNull();
    expect(pulls).toBeLessThan(10);
  });
});
