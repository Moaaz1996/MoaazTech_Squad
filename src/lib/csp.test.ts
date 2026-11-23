import { describe, expect, it } from 'vitest';

import { API_CSP, contentSecurityPolicy, supabaseOrigins } from './csp';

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
});
