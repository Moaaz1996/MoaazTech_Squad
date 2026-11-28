import { afterEach, describe, expect, it } from 'vitest';

import { EnvError, parseServerEnv, resetServerEnvCache, serverEnv } from './env';

describe('server environment (fail fast)', () => {
  afterEach(() => resetServerEnvCache());

  it('applies defaults when optional variables are not set', () => {
    const env = parseServerEnv({});
    expect(env.SESSION_IDLE_MINUTES).toBe(60); // RULE-065
    expect(env.SESSION_MAX_HOURS).toBe(12); // RULE-065 (CR-007 D-1, TD-057)
    expect(env.NODE_ENV).toBe('development');
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it('accepts well-formed values and coerces numbers', () => {
    const env = parseServerEnv({
      DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
      APP_KEK: Buffer.alloc(32, 1).toString('base64'),
      APP_KEK_VERSION: '2',
      NEXT_PUBLIC_APP_URL: 'https://msq.test',
      SESSION_IDLE_MINUTES: '30',
      SESSION_MAX_HOURS: '8',
    });
    expect(env.APP_KEK_VERSION).toBe(2);
    expect(env.SESSION_IDLE_MINUTES).toBe(30);
    expect(env.SESSION_MAX_HOURS).toBe(8);
  });

  it('treats empty strings as not set', () => {
    expect(parseServerEnv({ DATABASE_URL: '' }).DATABASE_URL).toBeUndefined();
  });

  it('reports the names (never the values) of malformed variables', () => {
    const secretValue = 'not-a-url-but-a-secret';
    let caught: unknown;
    try {
      parseServerEnv({ DATABASE_URL: secretValue, APP_KEK: 'short', NEXT_PUBLIC_APP_URL: 'nope' });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(EnvError);
    const envError = caught as EnvError;
    expect(envError.invalidNames).toEqual(['APP_KEK', 'DATABASE_URL', 'NEXT_PUBLIC_APP_URL']);
    expect(envError.message).not.toContain(secretValue);
  });

  it('caches the parsed process environment', () => {
    const first = serverEnv();
    expect(serverEnv()).toBe(first);
  });
});

describe('deployment environment', () => {
  it('requires the core secrets on Vercel deployments and never allows e2e fakes there', async () => {
    const { e2eUpstreamOrigin } = await import('./env');
    expect(() => parseServerEnv({ VERCEL_ENV: 'preview' })).toThrowError(
      expect.objectContaining({
        invalidNames: [
          'APP_KEK',
          'DATABASE_URL',
          'IP_HASH_SALT',
          'NEXT_PUBLIC_APP_URL',
          'NEXT_PUBLIC_SUPABASE_URL',
          'SUPABASE_SECRET_KEY',
        ],
      }),
    );
    const full = {
      VERCEL_ENV: 'production',
      NEXT_PUBLIC_APP_URL: 'https://msq.test',
      NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co',
      SUPABASE_SECRET_KEY: 'sb_secret_x',
      DATABASE_URL: 'postgres://u:p@h/db',
      APP_KEK: Buffer.alloc(32, 1).toString('base64'),
      IP_HASH_SALT: 'a-long-enough-salt',
    };
    expect(parseServerEnv(full).TRANSFER_NOTICE_VERSION).toBe(1);
    expect(() => parseServerEnv({ ...full, E2E_FAKES: '1' })).toThrowError(
      expect.objectContaining({ invalidNames: ['E2E_FAKES'] }),
    );
    expect(
      e2eUpstreamOrigin(parseServerEnv({ E2E_FAKES: '1', E2E_FAKE_UPSTREAM_ORIGIN: 'http://127.0.0.1:9' })),
    ).toBe('http://127.0.0.1:9');
    expect(
      e2eUpstreamOrigin(parseServerEnv({ E2E_FAKE_UPSTREAM_ORIGIN: 'http://127.0.0.1:9' })),
    ).toBeUndefined();

    // RULE-065 TC-200 (owner decision 2026-11-28): on a deployment SESSION_MAX_HOURS can only be lowered.
    expect(parseServerEnv({ ...full, SESSION_MAX_HOURS: '12' }).SESSION_MAX_HOURS).toBe(12);
    expect(parseServerEnv({ ...full, SESSION_MAX_HOURS: '4' }).SESSION_MAX_HOURS).toBe(4);
    expect(() => parseServerEnv({ ...full, SESSION_MAX_HOURS: '13' })).toThrowError(
      expect.objectContaining({ invalidNames: ['SESSION_MAX_HOURS'] }),
    );
    // Outside a deployment (tests on a test clock) a larger value is still allowed.
    expect(parseServerEnv({ SESSION_MAX_HOURS: '200000' }).SESSION_MAX_HOURS).toBe(200000);
  });
});
