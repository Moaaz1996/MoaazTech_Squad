import { afterEach, describe, expect, it } from 'vitest';

import { EnvError, parseServerEnv, resetServerEnvCache, serverEnv } from './env';

describe('server environment (fail fast)', () => {
  afterEach(() => resetServerEnvCache());

  it('applies defaults when optional variables are not set', () => {
    const env = parseServerEnv({});
    expect(env.SESSION_IDLE_MINUTES).toBe(60); // RULE-065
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
    });
    expect(env.APP_KEK_VERSION).toBe(2);
    expect(env.SESSION_IDLE_MINUTES).toBe(30);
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
