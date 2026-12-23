import { afterEach, describe, expect, it } from 'vitest';

import { fakeKey } from '../../tests/support/fake-keys';

import { EnvError, parseServerEnv, resetServerEnvCache, serverEnv } from './env';

describe('server environment (fail fast)', () => {
  afterEach(() => resetServerEnvCache());

  it('applies defaults when optional variables are not set', () => {
    const env = parseServerEnv({});
    expect(env.SESSION_IDLE_MINUTES).toBe(30); // RULE-065 (CR-020, ADR-038 §2)
    expect(env.SESSION_MAX_HOURS).toBe(12); // RULE-065 (CR-007 D-1, TD-057)
    expect(env.NODE_ENV).toBe('development');
    expect(env.DATABASE_URL).toBeUndefined();
  });

  it('US-103 ADR-039 the two Turnstile keys come together or not at all', () => {
    const [site, secret] = [`site-${'x'.repeat(8)}`, `not-real-${'x'.repeat(8)}`];
    expect(
      parseServerEnv({ TURNSTILE_SITE_KEY: site, TURNSTILE_SECRET_KEY: secret }).TURNSTILE_SITE_KEY,
    ).toBe(site);
    for (const one of [{ TURNSTILE_SITE_KEY: site }, { TURNSTILE_SECRET_KEY: secret }]) {
      expect(() => parseServerEnv(one)).toThrowError(EnvError);
    }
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

    // RULE-065 (CR-020, ADR-038 §2): the same for the 30-minute idle time-out.
    expect(parseServerEnv({ ...full, SESSION_IDLE_MINUTES: '10' }).SESSION_IDLE_MINUTES).toBe(10);
    expect(() => parseServerEnv({ ...full, SESSION_IDLE_MINUTES: '31' })).toThrowError(
      expect.objectContaining({ invalidNames: ['SESSION_IDLE_MINUTES'] }),
    );
    // RULE-065 TC-200 (owner decision 2026-11-28): on a deployment SESSION_MAX_HOURS can only be lowered.
    expect(parseServerEnv({ ...full, SESSION_MAX_HOURS: '12' }).SESSION_MAX_HOURS).toBe(12);
    expect(parseServerEnv({ ...full, SESSION_MAX_HOURS: '4' }).SESSION_MAX_HOURS).toBe(4);
    expect(() => parseServerEnv({ ...full, SESSION_MAX_HOURS: '13' })).toThrowError(
      expect.objectContaining({ invalidNames: ['SESSION_MAX_HOURS'] }),
    );
    // Outside a deployment (tests on a test clock) a larger value is still allowed.
    expect(parseServerEnv({ SESSION_MAX_HOURS: '200000' }).SESSION_MAX_HOURS).toBe(200000);
  });

  it('CR-008 storage provider: R2 by default; Supabase Storage needs its S3 keys, bucket and a hosted project URL', () => {
    const full = {
      VERCEL_ENV: 'production',
      NEXT_PUBLIC_APP_URL: 'https://msq.test',
      NEXT_PUBLIC_SUPABASE_URL: 'https://gsfiovkwqhikushiflss.supabase.co',
      SUPABASE_SECRET_KEY: 'sb_secret_x',
      DATABASE_URL: 'postgres://u:p@h/db',
      APP_KEK: Buffer.alloc(32, 1).toString('base64'),
      IP_HASH_SALT: 'a-long-enough-salt',
    };
    // Default R2: today's behaviour (storage optional; uploads answer 503 without it).
    expect(parseServerEnv(full).STORAGE_PROVIDER).toBe('r2');
    expect(parseServerEnv({}).SUPABASE_STORAGE_REGION).toBe('eu-central-1');
    expect(() => parseServerEnv({ STORAGE_PROVIDER: 's3' })).toThrowError(
      expect.objectContaining({ invalidNames: ['STORAGE_PROVIDER'] }),
    );
    // Supabase on a deployment: every setting by name, never a value.
    expect(() => parseServerEnv({ ...full, STORAGE_PROVIDER: 'supabase' })).toThrowError(
      expect.objectContaining({
        invalidNames: [
          'SUPABASE_STORAGE_BUCKET',
          'SUPABASE_STORAGE_S3_ACCESS_KEY_ID',
          'SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY',
        ],
      }),
    );
    const supabase = {
      ...full,
      STORAGE_PROVIDER: 'supabase',
      SUPABASE_STORAGE_S3_ACCESS_KEY_ID: 'f2b1c0de0123456789abcdef01234567',
      SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY: fakeKey('s3', 'secret'),
      SUPABASE_STORAGE_BUCKET: 'msq-staging',
    };
    expect(parseServerEnv(supabase)).toMatchObject({
      STORAGE_PROVIDER: 'supabase',
      SUPABASE_STORAGE_BUCKET: 'msq-staging',
    });
    // The storage host is derived from the project URL: a custom or malformed one is refused, not guessed.
    expect(() =>
      parseServerEnv({ ...supabase, NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.com' }),
    ).toThrowError(expect.objectContaining({ invalidNames: ['NEXT_PUBLIC_SUPABASE_URL'] }));
    // Bucket names follow the S3 rules; the backup bucket is a different one.
    expect(() => parseServerEnv({ ...supabase, SUPABASE_STORAGE_BUCKET: 'Bad Bucket' })).toThrowError(
      expect.objectContaining({ invalidNames: ['SUPABASE_STORAGE_BUCKET'] }),
    );
    expect(() => parseServerEnv({ ...supabase, SUPABASE_STORAGE_BACKUP_BUCKET: 'msq-staging' })).toThrowError(
      expect.objectContaining({ invalidNames: ['SUPABASE_STORAGE_BACKUP_BUCKET'] }),
    );
    expect(() => parseServerEnv({ ...supabase, SUPABASE_STORAGE_REGION: 'eu central' })).toThrowError(
      expect.objectContaining({ invalidNames: ['SUPABASE_STORAGE_REGION'] }),
    );
    // Per-file limit (MB): a whole number from 25 (documents always fit).
    expect(parseServerEnv({ ...supabase, STORAGE_MAX_FILE_MB: '5120' }).STORAGE_MAX_FILE_MB).toBe(5120);
    for (const bad of ['24', '0', '1.5', 'lots']) {
      expect(() => parseServerEnv({ STORAGE_MAX_FILE_MB: bad })).toThrowError(
        expect.objectContaining({ invalidNames: ['STORAGE_MAX_FILE_MB'] }),
      );
    }
    // Locally (no VERCEL_ENV) the keys may be missing: the app then runs without storage, as with R2.
    expect(parseServerEnv({ STORAGE_PROVIDER: 'supabase' }).SUPABASE_STORAGE_BUCKET).toBeUndefined();
  });
});

describe('CR-020 C1 hosts and database roles', () => {
  const pooler = (user: string) => `postgresql://${user}.projectref:pw@pooler.example.test:6543/postgres`;

  it('US-119 ADR-038 §1 APP_HOST and ADMIN_HOST come together and differ', () => {
    expect(parseServerEnv({}).APP_HOST).toBeUndefined();
    const env = parseServerEnv({ APP_HOST: 'app.example.test', ADMIN_HOST: 'admin.example.test' });
    expect([env.APP_HOST, env.ADMIN_HOST]).toEqual(['app.example.test', 'admin.example.test']);
    for (const source of [
      { APP_HOST: 'app.example.test' },
      { ADMIN_HOST: 'admin.example.test' },
      { APP_HOST: 'same.example.test', ADMIN_HOST: 'same.example.test' },
      { APP_HOST: 'https://app.example.test', ADMIN_HOST: 'admin.example.test' },
    ]) {
      expect(() => parseServerEnv(source), JSON.stringify(source)).toThrowError(EnvError);
    }
  });

  it('US-119 ADR-022 §1 a msq_app tenant connection needs the system and login connections too', () => {
    expect(() => parseServerEnv({ DATABASE_URL: pooler('msq_app') })).toThrowError(EnvError);
    expect(() =>
      parseServerEnv({ DATABASE_URL: pooler('msq_app'), SYSTEM_DATABASE_URL: pooler('msq_system') }),
    ).toThrowError(EnvError);
    const env = parseServerEnv({
      DATABASE_URL: pooler('msq_app'),
      SYSTEM_DATABASE_URL: pooler('msq_system'),
      GLOBAL_DATABASE_URL: pooler('msq_global'),
    });
    expect(env.GLOBAL_DATABASE_URL).toContain('msq_global');
    // Before the switch the one owner connection serves everything (unchanged behaviour).
    expect(parseServerEnv({ DATABASE_URL: pooler('postgres') }).SYSTEM_DATABASE_URL).toBeUndefined();
  });
});
