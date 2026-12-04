import { describe, expect, it } from 'vitest';

import { FakeS3 } from '../../../tests/support/fake-s3';
import { fakeKey } from '../../../tests/support/fake-keys';
import { parseServerEnv } from '../env';
import { objectStoreFromEnv } from './from-env';
import { R2ObjectStore } from './object-store';
import { SupabaseObjectStore } from './supabase-storage';

const noFetch = (async () => new Response(null, { status: 599 })) as unknown as typeof fetch;

describe('CR-008 storage provider switch', () => {
  it("R2 by default (today's behaviour); nothing when R2 is not configured", () => {
    expect(objectStoreFromEnv(parseServerEnv({}), noFetch)).toBeNull();
    const r2 = parseServerEnv({
      R2_ACCOUNT_ID: 'acct',
      R2_ACCESS_KEY_ID: 'id',
      R2_SECRET_ACCESS_KEY: fakeKey('r2'),
      R2_BUCKET: 'msq',
    });
    expect(objectStoreFromEnv(r2, noFetch)).toBeInstanceOf(R2ObjectStore);
    // R2 settings are ignored once Supabase is chosen.
    expect(objectStoreFromEnv({ ...r2, STORAGE_PROVIDER: 'supabase' }, noFetch)).toBeNull();
  });

  it('Supabase Storage with its S3 keys and bucket, on the endpoint derived from the project URL', async () => {
    const env = parseServerEnv({
      STORAGE_PROVIDER: 'supabase',
      NEXT_PUBLIC_SUPABASE_URL: 'https://gsfiovkwqhikushiflss.supabase.co',
      SUPABASE_STORAGE_S3_ACCESS_KEY_ID: 'key-id',
      SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY: fakeKey('s3'),
      SUPABASE_STORAGE_BUCKET: 'msq-staging',
    });
    const fake = new FakeS3({
      basePath: '/storage/v1/s3',
      bucket: 'msq-staging',
      region: 'eu-central-1',
      accessKeyId: 'key-id',
      secretAccessKey: fakeKey('s3'),
    });
    const store = objectStoreFromEnv(env, fake.fetch);
    expect(store).toBeInstanceOf(SupabaseObjectStore);
    await store!.put('doc-text/a/x.txt', 'hi', 'text/plain');
    expect(fake.objects.has('doc-text/a/x.txt')).toBe(true);
    // Missing a key, or a project URL the endpoint cannot be derived from: not configured.
    expect(objectStoreFromEnv({ ...env, SUPABASE_STORAGE_BUCKET: undefined }, noFetch)).toBeNull();
    expect(
      objectStoreFromEnv({ ...env, NEXT_PUBLIC_SUPABASE_URL: 'https://db.example.com' }, noFetch),
    ).toBeNull();
  });
});
