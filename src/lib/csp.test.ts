import { describe, expect, it } from 'vitest';

import {
  API_CSP,
  contentSecurityPolicy,
  R2_ORIGIN,
  r2Origin,
  storageOrigins,
  supabaseOrigins,
  TURNSTILE_ORIGIN,
} from './csp';

describe('TD-002 nonce-based Content Security Policy', () => {
  it('allows only nonce scripts (no unsafe-inline) and the origins the browser uses', () => {
    const csp = contentSecurityPolicy({
      nonce: 'abc123==',
      dev: false,
      supabaseUrl: 'https://ref.supabase.co',
    });
    const script = csp.split('; ').find((d) => d.startsWith('script-src'))!;
    expect(script).toBe("script-src 'self' 'nonce-abc123==' 'strict-dynamic'");
    expect(csp).toContain(
      "connect-src 'self' https://*.r2.cloudflarestorage.com https://ref.supabase.co wss://ref.supabase.co",
    );
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it("SEC-008 with the R2 account id, only that account's EU endpoint is allowed", () => {
    const id = '0123456789abcdef0123456789ABCDEF';
    const csp = contentSecurityPolicy({ nonce: 'n', dev: false, r2AccountId: id });
    expect(csp).toContain(`connect-src 'self' https://${id.toLowerCase()}.eu.r2.cloudflarestorage.com`);
    expect(csp).not.toContain('*.r2.cloudflarestorage.com');
    expect(r2Origin('not-an-account; script-src *')).toBe(R2_ORIGIN);
  });

  it('US-103 ADR-039 the Turnstile frame and script are allowed only when the bot check is configured', () => {
    const options = { nonce: 'n', dev: false };
    expect(contentSecurityPolicy(options)).not.toContain(TURNSTILE_ORIGIN);
    const csp = contentSecurityPolicy({ ...options, botCheck: true });
    expect(csp).toContain(`frame-src ${TURNSTILE_ORIGIN};`);
    expect(csp).toContain(`script-src 'self' 'nonce-n' 'strict-dynamic' ${TURNSTILE_ORIGIN};`);
  });

  it('development adds eval for React debugging and ws: for hot reload, never in production', () => {
    const csp = contentSecurityPolicy({ nonce: 'n', dev: true, extraConnect: ['http://127.0.0.1:54330'] });
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain('http://127.0.0.1:54330 ws:');
    expect(csp).not.toContain('upgrade-insecure-requests');
  });

  it('local Supabase uses ws:, bad URLs add nothing; API responses allow nothing', () => {
    expect(supabaseOrigins('http://127.0.0.1:54321')).toEqual([
      'http://127.0.0.1:54321',
      'ws://127.0.0.1:54321',
    ]);
    expect(supabaseOrigins('not a url')).toEqual([]);
    expect(supabaseOrigins(undefined)).toEqual([]);
    expect(API_CSP).toContain("default-src 'none'");
  });

  it('SEC-008 CR-008 with Supabase Storage, only the project storage origin is allowed, no R2 and no wildcard', () => {
    const csp = contentSecurityPolicy({
      nonce: 'n',
      dev: false,
      supabaseUrl: 'https://gsfiovkwqhikushiflss.supabase.co',
      storageProvider: 'supabase',
      r2AccountId: '0123456789abcdef0123456789abcdef',
    });
    const connect = csp.split('; ').find((d) => d.startsWith('connect-src'));
    expect(connect).toBe(
      "connect-src 'self' https://gsfiovkwqhikushiflss.storage.supabase.co https://gsfiovkwqhikushiflss.supabase.co wss://gsfiovkwqhikushiflss.supabase.co",
    );
    expect(csp).not.toContain('r2.cloudflarestorage.com');
    expect(connect).not.toContain('*');
  });

  it('SEC-008 CR-008 a project URL the storage host cannot be derived from adds no storage origin at all', () => {
    for (const supabaseUrl of ['https://db.example.com', 'not a url', undefined]) {
      const connect = contentSecurityPolicy({
        nonce: 'n',
        dev: false,
        supabaseUrl,
        storageProvider: 'supabase',
      })
        .split('; ')
        .find((d) => d.startsWith('connect-src'))!;
      expect(connect).not.toContain('storage.supabase.co');
      expect(connect).not.toContain('r2.cloudflarestorage.com');
      expect(connect).not.toContain('*');
    }
    expect(storageOrigins({ provider: 'supabase', supabaseUrl: 'http://127.0.0.1:54321' })).toEqual([
      'http://127.0.0.1:54321',
    ]);
    expect(storageOrigins({ provider: 'r2', r2AccountId: undefined })).toEqual([R2_ORIGIN]);
  });
});
