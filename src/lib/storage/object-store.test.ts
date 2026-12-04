import { describe, expect, it } from 'vitest';

import { R2ObjectStore, accountPrefixes } from './object-store';

const config = {
  accountId: 'acct123',
  accessKeyId: 'AKIDEXAMPLE',
  secretAccessKey: 'test-secret-not-real',
  bucket: 'msq-test',
};

describe('ADR-006 R2 object storage', () => {
  it('US-019 presigns a PUT for one key, length and type on the EU endpoint, valid 10 minutes', async () => {
    const store = new R2ObjectStore(config);
    const now = new Date('2026-11-21T09:00:00Z');
    const signed = await store.presignPut('documents/a/b c', {
      contentType: 'application/pdf',
      contentLength: 2048,
      expiresInSeconds: 600,
      now,
    });
    const url = new URL(signed.uploadUrl);
    expect(url.origin).toBe('https://acct123.eu.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/msq-test/documents/a/b%20c');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get('X-Amz-Date')).toBe('20261121T090000Z');
    expect(signed.headers).toEqual({ 'Content-Type': 'application/pdf' });
    expect(signed.expiresAt.toISOString()).toBe('2026-11-21T09:10:00.000Z');
  });

  it('gets, puts and deletes with signed requests; a missing object is null', async () => {
    const calls: { method: string; url: string; auth: string | null }[] = [];
    const objects = new Map<string, Uint8Array>();
    const fakeFetch = (async (url: string, init: RequestInit) => {
      const input = new Request(url, init);
      calls.push({ method: input.method, url: input.url, auth: input.headers.get('authorization') });
      const key = new URL(input.url).pathname;
      if (input.method === 'PUT') objects.set(key, new Uint8Array(await input.arrayBuffer()));
      if (input.method === 'DELETE') objects.delete(key);
      if (input.method === 'HEAD') return new Response(null, { status: objects.has(key) ? 200 : 404 });
      if (input.method === 'GET') {
        const body = objects.get(key);
        return body ? new Response(body as BodyInit) : new Response('', { status: 404 });
      }
      return new Response('', { status: 200 });
    }) as unknown as typeof fetch;
    const store = new R2ObjectStore({ ...config, endpointOverride: 'http://127.0.0.1:9', fetch: fakeFetch });
    await store.put('doc-text/x.txt', 'hello', 'text/plain');
    expect(new TextDecoder().decode((await store.get('doc-text/x.txt')) ?? undefined)).toBe('hello');
    expect(await store.exists('doc-text/x.txt')).toBe(true);
    await store.delete('doc-text/x.txt');
    expect(await store.exists('doc-text/x.txt')).toBe(false);
    expect(await store.get('doc-text/x.txt')).toBeNull();
    expect(calls[0]?.url).toBe('http://127.0.0.1:9/r2/msq-test/doc-text/x.txt');
    expect(calls.every((c) => c.auth?.startsWith('AWS4-HMAC-SHA256'))).toBe(true);
  });

  it('DEF-027 sends the body with its length as URL plus init, not as a Request object', async () => {
    const seen: { input: unknown; init: RequestInit | undefined }[] = [];
    const fakeFetch = (async (input: unknown, init?: RequestInit) => {
      seen.push({ input, init });
      return new Response('', { status: 200 });
    }) as unknown as typeof fetch;
    const store = new R2ObjectStore({ ...config, fetch: fakeFetch });
    const zip = new Uint8Array(1000);
    await store.put('exports/a/e.zip', zip, 'application/zip');
    const [call] = seen;
    expect(typeof call?.input).toBe('string');
    expect(call?.init?.method).toBe('PUT');
    expect(call?.init?.body).toBe(zip);
    const headers = new Headers(call?.init?.headers);
    expect(headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 /);
    expect(headers.get('content-type')).toBe('application/zip');
  });

  it('reports storage failures', async () => {
    const failing = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
    const store = new R2ObjectStore({ ...config, fetch: failing });
    await expect(store.get('k')).rejects.toThrow('STORAGE_GET_FAILED_500');
    await expect(store.put('k', 'v', 'text/plain')).rejects.toThrow('STORAGE_PUT_FAILED_500');
    await expect(store.delete('k')).rejects.toThrow('STORAGE_DELETE_FAILED_500');
    await expect(store.exists('k')).rejects.toThrow('STORAGE_HEAD_FAILED_500');
    await expect(store.list('p/')).rejects.toThrow('STORAGE_LIST_FAILED_500');
  });

  it('US-056 lists every key under a prefix across pages (ListObjectsV2, XML entities decoded)', async () => {
    const seen: URL[] = [];
    const pages = [
      `<ListBucketResult><Contents><Key>documents/a/1</Key></Contents><Contents><Key>documents/a/R&amp;D.pdf</Key></Contents><IsTruncated>true</IsTruncated><NextContinuationToken>t-2</NextContinuationToken></ListBucketResult>`,
      `<ListBucketResult><Contents><Key>documents/a/3</Key></Contents><IsTruncated>false</IsTruncated></ListBucketResult>`,
    ];
    const fakeFetch = (async (url: string) => {
      seen.push(new URL(url));
      return new Response(pages[seen.length - 1] ?? '');
    }) as unknown as typeof fetch;
    const store = new R2ObjectStore({ ...config, fetch: fakeFetch });
    expect(await store.list('documents/a/')).toEqual([
      'documents/a/1',
      'documents/a/R&D.pdf',
      'documents/a/3',
    ]);
    expect(seen[0]?.searchParams.get('list-type')).toBe('2');
    expect(seen[0]?.searchParams.get('prefix')).toBe('documents/a/');
    expect(seen[1]?.searchParams.get('continuation-token')).toBe('t-2');
  });

  it('TD-047 lists only objects last modified before a time; an entry without a date is kept', async () => {
    const xml = `<ListBucketResult>
      <Contents><Key>documents/a/old</Key><LastModified>2026-11-21T08:59:59.000Z</LastModified></Contents>
      <Contents><Key>documents/a/same</Key><LastModified>2026-11-21T09:00:00.000Z</LastModified></Contents>
      <Contents><Key>documents/a/new</Key><LastModified>2026-11-21T10:00:00.000Z</LastModified></Contents>
      <Contents><Key>documents/a/undated</Key></Contents>
      <IsTruncated>false</IsTruncated></ListBucketResult>`;
    const fakeFetch = (async () => new Response(xml)) as unknown as typeof fetch;
    const store = new R2ObjectStore({ ...config, fetch: fakeFetch });
    expect(await store.list('documents/a/', { modifiedBefore: new Date('2026-11-21T09:00:00Z') })).toEqual([
      'documents/a/old',
    ]);
    expect(await store.list('documents/a/')).toHaveLength(4);
  });

  it('US-055 presigns a GET with an expiry and a safe download name', async () => {
    const store = new R2ObjectStore(config);
    const url = new URL(
      await store.presignGet('exports/a/e.zip', {
        expiresInSeconds: 3600,
        now: new Date('2026-11-21T09:00:00Z'),
        filename: 'msq export "1".zip',
      }),
    );
    expect(url.pathname).toBe('/msq-test/exports/a/e.zip');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('3600');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    expect(url.searchParams.get('response-content-disposition')).toBe(
      'attachment; filename="msq_export__1_.zip"',
    );
  });

  it('US-056 every account prefix is listed for delete everything', () => {
    expect(accountPrefixes('acc')).toEqual([
      'documents/acc/',
      'doc-text/acc/',
      'meeting-audio/acc/',
      'meeting-text/acc/',
      'exports/acc/',
    ]);
  });
});
