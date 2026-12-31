import type { ObjectStore, SignedUpload } from '@/lib/storage/object-store';
import type { Clock } from '@/lib/time/clock';

/** In-memory object storage with the R2 port's behaviour (tests only, no network). */
export class MemoryObjectStore implements ObjectStore {
  readonly objects = new Map<string, Uint8Array>();
  /** Last write time of each object (R2 LastModified), from the test clock when one is given. */
  readonly modified = new Map<string, Date>();

  constructor(private readonly clock?: Clock) {}

  private touch(key: string): void {
    this.modified.set(key, this.clock?.now() ?? new Date());
  }
  readonly presigned: { key: string; contentType: string; contentLength: number }[] = [];
  readonly deleted: string[] = [];

  async presignPut(
    key: string,
    options: { contentType: string; contentLength: number; expiresInSeconds: number; now: Date },
  ): Promise<SignedUpload> {
    this.presigned.push({ key, contentType: options.contentType, contentLength: options.contentLength });
    return {
      uploadUrl: `https://storage.test/${key}?X-Amz-Expires=${options.expiresInSeconds}`,
      headers: { 'Content-Type': options.contentType },
      expiresAt: new Date(options.now.getTime() + options.expiresInSeconds * 1000),
    };
  }

  /** What the browser does with the signed URL. */
  upload(key: string, bytes: Uint8Array): void {
    this.objects.set(key, bytes);
    this.touch(key);
  }

  async exists(key: string): Promise<boolean> {
    return this.objects.has(key);
  }

  async size(key: string): Promise<number | null> {
    return this.objects.get(key)?.byteLength ?? null;
  }

  async get(key: string): Promise<Uint8Array | null> {
    return this.objects.get(key) ?? null;
  }

  readonly contentTypes = new Map<string, string>();

  async put(key: string, body: Uint8Array | string, contentType?: string): Promise<void> {
    if (contentType) this.contentTypes.set(key, contentType);
    this.objects.set(key, typeof body === 'string' ? new TextEncoder().encode(body) : body);
    this.touch(key);
  }

  async delete(key: string): Promise<void> {
    this.deleted.push(key);
    this.objects.delete(key);
    this.modified.delete(key);
  }

  async list(prefix: string, options: { modifiedBefore?: Date } = {}): Promise<string[]> {
    const before = options.modifiedBefore?.getTime();
    return [...this.objects.keys()]
      .filter((key) => key.startsWith(prefix))
      .filter((key) => before === undefined || (this.modified.get(key)?.getTime() ?? Infinity) < before)
      .sort();
  }

  async presignGet(
    key: string,
    options: { expiresInSeconds: number; now: Date; filename?: string },
  ): Promise<string> {
    const expires = new Date(options.now.getTime() + options.expiresInSeconds * 1000).toISOString();
    return `https://storage.test/${key}?X-Amz-Expires=${options.expiresInSeconds}&expires=${encodeURIComponent(expires)}`;
  }

  reset(): void {
    this.objects.clear();
    this.modified.clear();
    this.presigned.length = 0;
    this.deleted.length = 0;
  }
}
