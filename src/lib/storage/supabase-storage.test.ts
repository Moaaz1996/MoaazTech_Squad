import { describe, expect, it } from 'vitest';

import { FakeS3 } from '../../../tests/support/fake-s3';
import { fakeKey } from '../../../tests/support/fake-keys';
import { MutableClock } from '../../../tests/support/mutable-clock';
import { R2ObjectStore } from './object-store';
import { supabaseProjectRef, supabaseStorageEndpoint, supabaseStorageOrigin } from './supabase-endpoint';
import { SupabaseObjectStore } from './supabase-storage';

const REF = 'abcdefghijklmnopqrst';
const PROJECT_URL = `https://${REF}.supabase.co`;
const ACCESS_KEY_ID = 'f2b1c0de0123456789abcdef01234567';
const SECRET = fakeKey('s3', 'secret');

function setup(options: { pageSize?: number; region?: string } = {}) {
  const clock = new MutableClock('2026-12-03T09:00:00Z');
  const fake = new FakeS3({
    basePath: '/storage/v1/s3',
    bucket: 'msq-staging',
    region: 'eu-central-1',
    accessKeyId: ACCESS_KEY_ID,
    secretAccessKey: SECRET,
    now: () => clock.now(),
    pageSize: options.pageSize,
  });
  const store = new SupabaseObjectStore({
    projectUrl: PROJECT_URL,
    region: options.region ?? 'eu-central-1',
    accessKeyId: ACCESS_KEY_ID,
    secretAccessKey: SECRET,
    bucket: 'msq-staging',
    fetch: fake.fetch,
  });
  return { clock, fake, store };
}

/** What the browser does with a signed upload: PUT the bytes with the returned headers. */
async function browserPut(
  fake: FakeS3,
  signed: { uploadUrl: string; headers: Record<string, string> },
  bytes: Uint8Array,
  headers = signed.headers,
): Promise<number> {
  const res = await fake.fetch(signed.uploadUrl, { method: 'PUT', headers, body: bytes as BodyInit });
  return res.status;
}

describe('ADR-006 / CR-008 Supabase Storage endpoint', () => {
  it('derives the direct storage host of a hosted project, the local path on loopback, nothing otherwise', () => {
    expect(supabaseProjectRef(PROJECT_URL)).toBe(REF);
    expect(supabaseStorageEndpoint(PROJECT_URL)).toBe(`https://${REF}.storage.supabase.co/storage/v1/s3`);
    expect(supabaseStorageOrigin(`${PROJECT_URL}/`)).toBe(`https://${REF}.storage.supabase.co`);
    expect(supabaseStorageEndpoint('http://127.0.0.1:54321')).toBe('http://127.0.0.1:54321/storage/v1/s3');
    expect(supabaseStorageEndpoint('http://localhost:54321')).toBe('http://localhost:54321/storage/v1/s3');
    // Never guessed: plain http on a public host, custom domains, other hosts, paths, ports, bad refs.
    for (const url of [
      `http://${REF}.supabase.co`,
      'https://api.example.com',
      `https://${REF}.supabase.co.evil.test`,
      `https://${REF}.supabase.co/rest`,
      `https://${REF}.supabase.co:8443`,
      'https://short.supabase.co',
      'not a url',
      undefined,
    ]) {
      expect(supabaseStorageEndpoint(url)).toBeNull();
    }
    expect(
      () =>
        new SupabaseObjectStore({
          projectUrl: 'https://x.example',
          region: 'eu-central-1',
          accessKeyId: 'a',
          secretAccessKey: 'b',
          bucket: 'c',
        }),
    ).toThrow('SUPABASE_STORAGE_ENDPOINT_UNKNOWN');
  });
});

describe('ADR-006 / CR-008 Supabase Storage over the S3 protocol', () => {
  it('US-019 presigns a PUT on the storage host for one key, exact length and type, region eu-central-1', async () => {
    const { store } = setup();
    const now = new Date('2026-12-03T09:00:00Z');
    const signed = await store.presignPut('documents/a/b c', {
      contentType: 'application/pdf',
      contentLength: 2048,
      expiresInSeconds: 600,
      now,
    });
    const url = new URL(signed.uploadUrl);
    expect(url.origin).toBe(`https://${REF}.storage.supabase.co`);
    expect(url.pathname).toBe('/storage/v1/s3/msq-staging/documents/a/b%20c');
    expect(url.searchParams.get('X-Amz-Credential')).toBe(
      `${ACCESS_KEY_ID}/20261203/eu-central-1/s3/aws4_request`,
    );
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(signed.headers).toEqual({ 'Content-Type': 'application/pdf' });
    expect(signed.expiresAt.toISOString()).toBe('2026-12-03T09:10:00.000Z');
  });

  it('US-019 RULE-011 the signed upload accepts exactly the signed bytes; another length, type or key is refused', async () => {
    const { fake, store, clock } = setup();
    const bytes = new TextEncoder().encode('%PDF-1.7 hello');
    const signed = await store.presignPut('documents/acc/doc1', {
      contentType: 'application/pdf',
      contentLength: bytes.byteLength,
      expiresInSeconds: 600,
      now: clock.now(),
    });
    // Wrong length, wrong type, another key: signature mismatch.
    expect(await browserPut(fake, signed, new TextEncoder().encode('%PDF-1.7 hello!'))).toBe(403);
    expect(await browserPut(fake, signed, bytes, { 'Content-Type': 'text/html' })).toBe(403);
    const otherKey = signed.uploadUrl.replace('/doc1?', '/doc2?');
    expect(await browserPut(fake, { ...signed, uploadUrl: otherKey }, bytes)).toBe(403);
    expect(fake.objects.size).toBe(0);
    // The signed request itself.
    expect(await browserPut(fake, signed, bytes)).toBe(200);
    expect(fake.objects.get('documents/acc/doc1')).toMatchObject({ contentType: 'application/pdf' });
    expect(await store.get('documents/acc/doc1')).toEqual(bytes);
  });

  it('US-019 an expired upload URL is refused', async () => {
    const { fake, store, clock } = setup();
    const bytes = new Uint8Array([1, 2, 3]);
    const signed = await store.presignPut('meeting-audio/acc/m/01.webm', {
      contentType: 'application/octet-stream',
      contentLength: 3,
      expiresInSeconds: 600,
      now: clock.now(),
    });
    clock.advance(600_001);
    expect(await browserPut(fake, signed, bytes)).toBe(403);
    expect(fake.objects.size).toBe(0);
  });

  it('a wrong signing region or key is refused by the service', async () => {
    const { fake, store } = setup({ region: 'us-east-1' });
    await expect(store.put('doc-text/x.txt', 'hello', 'text/plain')).rejects.toThrow(
      'STORAGE_PUT_FAILED_403',
    );
    expect(fake.requests.at(-1)).toMatchObject({ method: 'PUT', status: 403 });
  });

  it('gets, puts, checks and deletes with signed requests; a missing object is null; deleting twice is fine', async () => {
    const { fake, store } = setup();
    await store.put('doc-text/acc/x.txt', 'hello', 'text/plain; charset=utf-8');
    expect(fake.objects.get('doc-text/acc/x.txt')?.contentType).toBe('text/plain; charset=utf-8');
    expect(new TextDecoder().decode((await store.get('doc-text/acc/x.txt')) ?? undefined)).toBe('hello');
    expect(await store.exists('doc-text/acc/x.txt')).toBe(true);
    await store.delete('doc-text/acc/x.txt');
    await store.delete('doc-text/acc/x.txt');
    expect(await store.exists('doc-text/acc/x.txt')).toBe(false);
    expect(await store.get('doc-text/acc/x.txt')).toBeNull();
    expect(fake.requests.every((r) => !r.presigned && r.status < 500)).toBe(true);
  });

  it('US-056 lists every key under a prefix across pages, keys with XML entities decoded', async () => {
    const { store } = setup({ pageSize: 2 });
    for (const key of [
      'documents/a/1',
      'documents/a/R&D <x>.pdf',
      'documents/a/3',
      'documents/b/1',
      'exports/a/e.zip',
    ]) {
      await store.put(key, 'x', 'application/octet-stream');
    }
    expect(await store.list('documents/a/')).toEqual([
      'documents/a/1',
      'documents/a/3',
      'documents/a/R&D <x>.pdf',
    ]);
    expect(await store.list('nothing/')).toEqual([]);
  });

  it('TD-047 lists only objects last modified before a time (LastModified from the service)', async () => {
    const { store, clock } = setup();
    await store.put('documents/a/old', 'x', 'text/plain');
    clock.advance(60_000);
    const cut = clock.now();
    await store.put('documents/a/new', 'x', 'text/plain');
    expect(await store.list('documents/a/', { modifiedBefore: cut })).toEqual(['documents/a/old']);
  });

  it('US-055 RULE-063 presigns a 15-minute export GET with a safe download name; it works once, then expires', async () => {
    const { fake, store, clock } = setup();
    await store.put('exports/acc/e.zip', new Uint8Array([80, 75, 3, 4]), 'application/zip');
    const link = await store.presignGet('exports/acc/e.zip', {
      expiresInSeconds: 900,
      now: clock.now(),
      filename: 'msq export "1".zip',
    });
    const url = new URL(link);
    expect(url.origin).toBe(`https://${REF}.storage.supabase.co`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(url.searchParams.get('response-content-disposition')).toBe(
      'attachment; filename="msq_export__1_.zip"',
    );
    const res = await fake.fetch(link);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="msq_export__1_.zip"');
    // A tampered download name breaks the signature.
    url.searchParams.set('response-content-disposition', 'inline');
    expect((await fake.fetch(url.toString())).status).toBe(403);
    clock.advance(900_001);
    expect((await fake.fetch(link)).status).toBe(403);
  });

  it('R2 keeps its EU endpoint and region "auto" on the shared S3 implementation', async () => {
    const fake = new FakeS3({
      basePath: '',
      bucket: 'msq-test',
      region: 'auto',
      accessKeyId: ACCESS_KEY_ID,
      secretAccessKey: SECRET,
    });
    const store = new R2ObjectStore({
      accountId: 'acct',
      accessKeyId: ACCESS_KEY_ID,
      secretAccessKey: SECRET,
      bucket: 'msq-test',
      fetch: fake.fetch,
    });
    await store.put('documents/a/1', 'x', 'text/plain');
    expect(await store.list('documents/')).toEqual(['documents/a/1']);
  });
});
