import { AwsV4Signer } from 'aws4fetch';

/**
 * In-process fake of an S3-compatible service (Supabase Storage's S3 protocol or R2) for tests: no network.
 * It verifies AWS Signature V4 like the real service (header auth and presigned query, access key, region and
 * expiry), so a URL signed for another key, length, type or region is refused with 403. Objects keep their
 * content type and a LastModified time from the given clock. ListObjectsV2 pages with `pageSize` keys.
 */
export interface FakeS3Options {
  /** Path before the bucket, e.g. `/storage/v1/s3` (Supabase) or '' (R2). */
  basePath: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  now?: () => Date;
  pageSize?: number;
}

export interface StoredObject {
  body: Uint8Array;
  contentType: string;
  modified: Date;
}

export interface FakeS3Request {
  method: string;
  key: string | null;
  presigned: boolean;
  status: number;
}

const SIGNING_PARAMS = new Set([
  'X-Amz-Algorithm',
  'X-Amz-Credential',
  'X-Amz-Date',
  'X-Amz-SignedHeaders',
  'X-Amz-Signature',
  'X-Amz-Security-Token',
]);

function xmlEscape(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function parseAmzDate(value: string): number {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value);
  if (!m) return Number.NaN;
  return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!);
}

export class FakeS3 {
  /** Objects by key (relative to the bucket). */
  readonly objects = new Map<string, StoredObject>();
  readonly requests: FakeS3Request[] = [];
  private readonly now: () => Date;

  constructor(private readonly options: FakeS3Options) {
    this.now = options.now ?? (() => new Date());
  }

  /** A `fetch` that serves this fake for any origin (the path decides). */
  readonly fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = input instanceof Request && !init ? input : new Request(input, init);
    const body = new Uint8Array(await request.arrayBuffer());
    return this.handle(request, body);
  }) as typeof fetch;

  private bucketPath(): string {
    return `${this.options.basePath}/${this.options.bucket}`;
  }

  private keyOf(url: URL): string | null | undefined {
    const bucket = this.bucketPath();
    if (url.pathname === bucket || url.pathname === `${bucket}/`) return null; // bucket-level
    if (!url.pathname.startsWith(`${bucket}/`)) return undefined;
    return decodeURIComponent(url.pathname.slice(bucket.length + 1));
  }

  private async handle(request: Request, body: Uint8Array): Promise<Response> {
    const url = new URL(request.url);
    const cors = { 'access-control-allow-origin': '*' };
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 200,
        headers: {
          ...cors,
          'access-control-allow-methods': 'GET, PUT, HEAD, DELETE',
          'access-control-allow-headers': '*',
        },
      });
    }
    const key = this.keyOf(url);
    const presigned = url.searchParams.has('X-Amz-Signature');
    const record = (status: number) =>
      this.requests.push({ method: request.method, key: key ?? null, presigned, status });
    if (key === undefined) {
      record(404);
      return this.error(404, 'NoSuchBucket');
    }
    if (!(await this.verify(request, url, body.byteLength, presigned))) {
      record(403);
      return this.error(403, 'SignatureDoesNotMatch');
    }
    const response = this.serve(request.method, key, url, body, request.headers.get('content-type'));
    record(response.status);
    return response;
  }

  private serve(
    method: string,
    key: string | null,
    url: URL,
    body: Uint8Array,
    contentType: string | null,
  ): Response {
    if (key === null) {
      if (method === 'GET' && url.searchParams.get('list-type') === '2') return this.list(url);
      return this.error(400, 'InvalidRequest');
    }
    switch (method) {
      case 'PUT':
        this.objects.set(key, {
          body,
          contentType: contentType ?? 'application/octet-stream',
          modified: this.now(),
        });
        return new Response(null, { status: 200 });
      case 'DELETE':
        this.objects.delete(key);
        return new Response(null, { status: 204 });
      case 'HEAD':
      case 'GET': {
        const object = this.objects.get(key);
        if (!object)
          return method === 'HEAD' ? new Response(null, { status: 404 }) : this.error(404, 'NoSuchKey');
        const headers: Record<string, string> = {
          'content-type': object.contentType,
          'last-modified': object.modified.toUTCString(),
        };
        const disposition = url.searchParams.get('response-content-disposition');
        if (disposition) headers['content-disposition'] = disposition;
        return new Response(method === 'HEAD' ? null : (object.body as BodyInit), { status: 200, headers });
      }
      default:
        return this.error(405, 'MethodNotAllowed');
    }
  }

  private list(url: URL): Response {
    const prefix = url.searchParams.get('prefix') ?? '';
    const pageSize = this.options.pageSize ?? 1000;
    const start = Number(url.searchParams.get('continuation-token') ?? '0');
    const keys = [...this.objects.keys()].filter((k) => k.startsWith(prefix)).sort();
    const page = keys.slice(start, start + pageSize);
    const truncated = start + pageSize < keys.length;
    const contents = page
      .map(
        (k) =>
          `<Contents><Key>${xmlEscape(k)}</Key><LastModified>${this.objects.get(k)!.modified.toISOString()}</LastModified><Size>${this.objects.get(k)!.body.byteLength}</Size></Contents>`,
      )
      .join('');
    const next = truncated ? `<NextContinuationToken>${start + pageSize}</NextContinuationToken>` : '';
    return new Response(
      `<?xml version="1.0" encoding="UTF-8"?><ListBucketResult><Name>${this.options.bucket}</Name><Prefix>${xmlEscape(prefix)}</Prefix>${contents}<IsTruncated>${truncated}</IsTruncated>${next}</ListBucketResult>`,
      { status: 200, headers: { 'content-type': 'application/xml' } },
    );
  }

  private error(status: number, code: string): Response {
    return new Response(`<?xml version="1.0" encoding="UTF-8"?><Error><Code>${code}</Code></Error>`, {
      status,
      headers: { 'content-type': 'application/xml' },
    });
  }

  /** Recomputes the SigV4 signature from what actually arrived (real length and type) and compares. */
  private async verify(request: Request, url: URL, length: number, presigned: boolean): Promise<boolean> {
    const { accessKeyId, secretAccessKey, region } = this.options;
    let credential: string | null;
    let signedHeaders: string | null;
    let signature: string | null;
    let datetime: string | null;
    if (presigned) {
      credential = url.searchParams.get('X-Amz-Credential');
      signedHeaders = url.searchParams.get('X-Amz-SignedHeaders');
      signature = url.searchParams.get('X-Amz-Signature');
      datetime = url.searchParams.get('X-Amz-Date');
      const expires = Number(url.searchParams.get('X-Amz-Expires'));
      // S3 allows at most 7 days; past the expiry the URL is refused.
      if (!datetime || !Number.isInteger(expires) || expires < 1 || expires > 604_800) return false;
      if (this.now().getTime() > parseAmzDate(datetime) + expires * 1000) return false;
    } else {
      const auth = request.headers.get('authorization') ?? '';
      const m = /^AWS4-HMAC-SHA256 Credential=([^,]+), SignedHeaders=([^,]+), Signature=([0-9a-f]{64})$/.exec(
        auth,
      );
      credential = m?.[1] ?? null;
      signedHeaders = m?.[2] ?? null;
      signature = m?.[3] ?? null;
      datetime = request.headers.get('x-amz-date');
    }
    if (!credential || !signedHeaders || !signature || !datetime) return false;
    const [key, date, scopeRegion, service] = credential.split('/');
    if (key !== accessKeyId || scopeRegion !== region || service !== 's3' || date !== datetime.slice(0, 8))
      return false;

    const headers = new Headers();
    for (const name of signedHeaders.split(';')) {
      if (name === 'host') continue;
      const value = name === 'content-length' ? String(length) : request.headers.get(name);
      if (value === null) return false;
      headers.set(name, value);
    }
    const unsigned = new URL(url);
    for (const param of SIGNING_PARAMS) unsigned.searchParams.delete(param);
    const signer = new AwsV4Signer({
      method: request.method,
      url: unsigned.toString(),
      headers,
      accessKeyId,
      secretAccessKey,
      service: 's3',
      region,
      datetime,
      signQuery: presigned,
      allHeaders: true,
    });
    if (signer.signedHeaders !== signedHeaders) return false;
    return (await signer.signature()) === signature;
  }
}
