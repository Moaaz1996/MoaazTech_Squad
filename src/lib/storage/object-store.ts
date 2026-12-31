import { AwsClient } from 'aws4fetch';

/**
 * Object storage port (ADR-006): documents, extracted text and later meeting audio and exports. The app talks
 * to Cloudflare R2 through the S3 API; tests use an in-memory store with the same behaviour.
 */
export interface SignedUpload {
  uploadUrl: string;
  /** Headers the browser must send with the PUT (they are part of the signature). */
  headers: Record<string, string>;
  expiresAt: Date;
}

export interface ObjectStore {
  /** Presigned PUT for one key and exact length, valid `expiresInSeconds` (ADR-006: 10 minutes). */
  presignPut(
    key: string,
    options: { contentType: string; contentLength: number; expiresInSeconds: number; now: Date },
  ): Promise<SignedUpload>;
  /** The object's bytes, or null when it does not exist. */
  get(key: string): Promise<Uint8Array | null>;
  /** True when the object exists (HEAD; no download). */
  exists(key: string): Promise<boolean>;
  /** Bytes of the object from the same HEAD, or null when it does not exist; 0 when the store does not say. */
  size(key: string): Promise<number | null>;
  put(key: string, body: Uint8Array | string, contentType: string): Promise<void>;
  /** Deleting a missing key is not an error. */
  delete(key: string): Promise<void>;
  /**
   * Keys under a prefix (all pages), for "delete everything" (RULE-062). With `modifiedBefore`, only objects last
   * written before that time (an object without a date is left out): the late sweep of TD-047 never touches files
   * the owner stored after the deletion.
   */
  list(prefix: string, options?: { modifiedBefore?: Date }): Promise<string[]>;
  /**
   * Presigned GET for one key, valid `expiresInSeconds` (exports, RULE-063). `filename` sets the download name
   * (Content-Disposition of the response), `contentType` its media type (recordings are uploaded as octet-stream).
   */
  presignGet(
    key: string,
    options: { expiresInSeconds: number; now: Date; filename?: string; contentType?: string },
  ): Promise<string>;
}

/** Storage key prefixes (ADR-006). */
export const STORAGE_PREFIX = {
  documents: 'documents/',
  docText: 'doc-text/',
  meetingAudio: 'meeting-audio/',
  meetingText: 'meeting-text/',
  exports: 'exports/',
} as const;

/** Training files of the platform's agents (ADR-044 §3): of no account, and no customer endpoint signs an address here. */
export const PLATFORM_AGENTS_PREFIX = 'platform-agents/';

/** Every prefix that holds an account's objects (`<prefix><accountId>/…`), for "delete everything". */
export function accountPrefixes(accountId: string): string[] {
  return Object.values(STORAGE_PREFIX).map((prefix) => `${prefix}${accountId}/`);
}

/** Decodes the five XML entities S3 uses in ListObjectsV2 keys. */
function xmlText(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Any S3-compatible service reached with path-style URLs (`<endpoint>/<bucket>/<key>`) and SigV4. */
export interface S3CompatibleConfig {
  /** Origin plus any path prefix, without the bucket (e.g. `https://<ref>.storage.supabase.co/storage/v1/s3`). */
  endpoint: string;
  /** SigV4 signing region (`auto` for R2, the project region for Supabase). */
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  fetch?: typeof fetch;
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Test-only origin replacing the R2 endpoint (e2e fake); undefined in every deployment. */
  endpointOverride?: string;
  fetch?: typeof fetch;
}

/** S3 timestamp `YYYYMMDDTHHMMSSZ` for the signature. */
function amzDate(now: Date): string {
  return now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

function encodeKey(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/');
}

/**
 * The storage port over the S3 API, signed with AWS Signature V4 (aws4fetch), path-style addressing. Objects are
 * private; the browser only ever gets short-lived presigned PUT (one key, exact length and type) and GET URLs.
 * Used by Cloudflare R2 and by Supabase Storage's S3 protocol (same operations: PutObject, GetObject, HeadObject,
 * DeleteObject, ListObjectsV2, SigV4 query presigning).
 */
export class S3CompatibleObjectStore implements ObjectStore {
  private readonly client: AwsClient;
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: S3CompatibleConfig) {
    this.client = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      service: 's3',
      region: config.region,
      retries: 0,
    });
    this.base = `${config.endpoint.replace(/\/+$/, '')}/${encodeURIComponent(config.bucket)}`;
    this.fetchImpl = config.fetch ?? fetch;
  }

  private url(key: string): string {
    return `${this.base}/${encodeKey(key)}`;
  }

  async presignPut(
    key: string,
    options: { contentType: string; contentLength: number; expiresInSeconds: number; now: Date },
  ): Promise<SignedUpload> {
    const url = new URL(this.url(key));
    url.searchParams.set('X-Amz-Expires', String(options.expiresInSeconds));
    const signed = await this.client.sign(url.toString(), {
      method: 'PUT',
      headers: { 'content-type': options.contentType, 'content-length': String(options.contentLength) },
      aws: { signQuery: true, allHeaders: true, datetime: amzDate(options.now) },
    });
    return {
      uploadUrl: signed.url,
      headers: { 'Content-Type': options.contentType },
      expiresAt: new Date(options.now.getTime() + options.expiresInSeconds * 1000),
    };
  }

  /**
   * DEF-027: the signed request is sent as URL plus init, never as a `Request` object. Next.js rebuilds a
   * `Request` input around its body stream, which drops the length; R2 then refuses the PUT with 411.
   */
  private async signedFetch(url: string, init: RequestInit): Promise<Response> {
    const signed = await this.client.sign(url, init);
    return this.fetchImpl(signed.url, { method: signed.method, headers: signed.headers, body: init.body });
  }

  private async send(key: string, init: RequestInit): Promise<Response> {
    return this.signedFetch(this.url(key), init);
  }

  async get(key: string): Promise<Uint8Array | null> {
    const res = await this.send(key, { method: 'GET' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`STORAGE_GET_FAILED_${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async exists(key: string): Promise<boolean> {
    return (await this.size(key)) !== null;
  }

  async size(key: string): Promise<number | null> {
    const res = await this.send(key, { method: 'HEAD' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`STORAGE_HEAD_FAILED_${res.status}`);
    return Number(res.headers.get('content-length')) || 0;
  }

  async put(key: string, body: Uint8Array | string, contentType: string): Promise<void> {
    const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
    const res = await this.send(key, {
      method: 'PUT',
      body: bytes as BodyInit,
      headers: { 'content-type': contentType },
    });
    if (!res.ok) throw new Error(`STORAGE_PUT_FAILED_${res.status}`);
  }

  async delete(key: string): Promise<void> {
    const res = await this.send(key, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`STORAGE_DELETE_FAILED_${res.status}`);
  }

  /** S3 ListObjectsV2, 1,000 keys per page, following continuation tokens. */
  async list(prefix: string, options: { modifiedBefore?: Date } = {}): Promise<string[]> {
    const keys: string[] = [];
    let token: string | null = null;
    do {
      const url = new URL(this.base);
      url.searchParams.set('list-type', '2');
      url.searchParams.set('prefix', prefix);
      if (token) url.searchParams.set('continuation-token', token);
      const res = await this.signedFetch(url.toString(), { method: 'GET' });
      if (!res.ok) throw new Error(`STORAGE_LIST_FAILED_${res.status}`);
      const xml = await res.text();
      for (const [, entry = ''] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
        const key = /<Key>([^<]*)<\/Key>/.exec(entry)?.[1];
        if (key === undefined) continue;
        if (options.modifiedBefore) {
          const modified = /<LastModified>([^<]*)<\/LastModified>/.exec(entry)?.[1];
          const at = modified ? Date.parse(modified) : Number.NaN;
          if (!(at < options.modifiedBefore.getTime())) continue;
        }
        keys.push(xmlText(key));
      }
      const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
      const next = /<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml);
      token = truncated && next?.[1] ? xmlText(next[1]) : null;
    } while (token);
    return keys;
  }

  async presignGet(
    key: string,
    options: { expiresInSeconds: number; now: Date; filename?: string; contentType?: string },
  ): Promise<string> {
    const url = new URL(this.url(key));
    url.searchParams.set('X-Amz-Expires', String(options.expiresInSeconds));
    if (options.filename) {
      url.searchParams.set(
        'response-content-disposition',
        `attachment; filename="${options.filename.replace(/[^A-Za-z0-9._-]/g, '_')}"`,
      );
    }
    if (options.contentType) url.searchParams.set('response-content-type', options.contentType);
    const signed = await this.client.sign(url.toString(), {
      method: 'GET',
      aws: { signQuery: true, datetime: amzDate(options.now) },
    });
    return signed.url;
  }
}

/** Cloudflare R2 over its S3 API, EU jurisdiction endpoint (ADR-006). */
export class R2ObjectStore extends S3CompatibleObjectStore {
  constructor(config: R2Config) {
    super({
      endpoint: config.endpointOverride
        ? `${config.endpointOverride.replace(/\/+$/, '')}/r2`
        : `https://${config.accountId}.eu.r2.cloudflarestorage.com`,
      region: 'auto',
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      bucket: config.bucket,
      fetch: config.fetch,
    });
  }
}
