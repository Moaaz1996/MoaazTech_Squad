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
  put(key: string, body: Uint8Array | string, contentType: string): Promise<void>;
  /** Deleting a missing key is not an error. */
  delete(key: string): Promise<void>;
}

/** Storage key prefixes (ADR-006). */
export const STORAGE_PREFIX = {
  documents: 'documents/',
  docText: 'doc-text/',
  meetingAudio: 'meeting-audio/',
  meetingText: 'meeting-text/',
} as const;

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
 * Cloudflare R2 over its S3 API, EU jurisdiction endpoint (ADR-006), signed with AWS Signature V4 (aws4fetch).
 * Objects are private; the browser only ever gets short-lived presigned PUT URLs.
 */
export class R2ObjectStore implements ObjectStore {
  private readonly client: AwsClient;
  private readonly base: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: R2Config) {
    this.client = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      service: 's3',
      region: 'auto',
      retries: 0,
    });
    const origin = config.endpointOverride
      ? `${config.endpointOverride.replace(/\/+$/, '')}/r2`
      : `https://${config.accountId}.eu.r2.cloudflarestorage.com`;
    this.base = `${origin}/${encodeURIComponent(config.bucket)}`;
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

  private async send(key: string, init: RequestInit): Promise<Response> {
    const request = await this.client.sign(this.url(key), init);
    return this.fetchImpl(request);
  }

  async get(key: string): Promise<Uint8Array | null> {
    const res = await this.send(key, { method: 'GET' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`STORAGE_GET_FAILED_${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  }

  async exists(key: string): Promise<boolean> {
    const res = await this.send(key, { method: 'HEAD' });
    if (res.status === 404) return false;
    if (!res.ok) throw new Error(`STORAGE_HEAD_FAILED_${res.status}`);
    return true;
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
}
