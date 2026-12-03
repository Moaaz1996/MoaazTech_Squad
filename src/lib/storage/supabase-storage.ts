import { S3CompatibleObjectStore } from './object-store';
import { supabaseStorageEndpoint } from './supabase-endpoint';

/**
 * Supabase Storage through its S3-compatible protocol (alternative to Cloudflare R2, ADR-006 / CR-008, owner decision
 * 2026-12-03). Same port and guarantees as R2: private bucket, server-side calls signed with the project's S3 access
 * keys, and SigV4 presigned PUT (one key, exact length and type signed) and GET URLs for the browser.
 *
 * Supabase docs (checked 2026-12-03): https://supabase.com/docs/guides/storage/s3/compatibility (PutObject, GetObject,
 * HeadObject, DeleteObject, ListObjectsV2 with prefix and continuation-token, SigV4 query presigning) and
 * https://supabase.com/docs/guides/storage/s3/authentication (endpoint `https://<ref>.storage.supabase.co/storage/v1/s3`,
 * the project region, path-style addressing; S3 access keys are server-only and reach every bucket, TD-064).
 */
export interface SupabaseStorageConfig {
  /** The project URL (`NEXT_PUBLIC_SUPABASE_URL`); the S3 endpoint is derived from it. */
  projectUrl: string;
  /** The project region, used in the SigV4 scope (staging: eu-central-1). */
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  fetch?: typeof fetch;
}

export class SupabaseObjectStore extends S3CompatibleObjectStore {
  constructor(config: SupabaseStorageConfig) {
    const endpoint = supabaseStorageEndpoint(config.projectUrl);
    if (!endpoint) throw new Error('SUPABASE_STORAGE_ENDPOINT_UNKNOWN');
    super({
      endpoint,
      region: config.region,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      bucket: config.bucket,
      fetch: config.fetch,
    });
  }
}
