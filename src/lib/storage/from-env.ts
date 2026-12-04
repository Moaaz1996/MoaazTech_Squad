import type { ServerEnv } from '../env';
import { R2ObjectStore, type ObjectStore } from './object-store';
import { supabaseStorageEndpoint } from './supabase-endpoint';
import { SupabaseObjectStore } from './supabase-storage';

type StorageEnv = Pick<
  ServerEnv,
  | 'STORAGE_PROVIDER'
  | 'R2_ACCOUNT_ID'
  | 'R2_ACCESS_KEY_ID'
  | 'R2_SECRET_ACCESS_KEY'
  | 'R2_BUCKET'
  | 'NEXT_PUBLIC_SUPABASE_URL'
  | 'SUPABASE_STORAGE_S3_ACCESS_KEY_ID'
  | 'SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY'
  | 'SUPABASE_STORAGE_BUCKET'
  | 'SUPABASE_STORAGE_REGION'
>;

/**
 * The object store chosen by `STORAGE_PROVIDER` (CR-008): Cloudflare R2 (default, ADR-006) or Supabase Storage over
 * its S3 protocol. Null when the chosen provider is not configured: the upload, meeting and export endpoints then
 * answer 503, as before. `r2EndpointOverride` is the e2e fake origin (never set on a deployment); Supabase needs
 * none, because its endpoint follows the project URL (the e2e fake stack serves `/storage/v1/s3`).
 */
export function objectStoreFromEnv(
  env: StorageEnv,
  fetchImpl: typeof fetch,
  r2EndpointOverride?: string,
): ObjectStore | null {
  if (env.STORAGE_PROVIDER === 'supabase') {
    const projectUrl = env.NEXT_PUBLIC_SUPABASE_URL;
    if (
      !projectUrl ||
      !env.SUPABASE_STORAGE_S3_ACCESS_KEY_ID ||
      !env.SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY ||
      !env.SUPABASE_STORAGE_BUCKET ||
      !supabaseStorageEndpoint(projectUrl)
    ) {
      return null;
    }
    return new SupabaseObjectStore({
      projectUrl,
      region: env.SUPABASE_STORAGE_REGION,
      accessKeyId: env.SUPABASE_STORAGE_S3_ACCESS_KEY_ID,
      secretAccessKey: env.SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY,
      bucket: env.SUPABASE_STORAGE_BUCKET,
      fetch: fetchImpl,
    });
  }
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET) return null;
  return new R2ObjectStore({
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_BUCKET,
    endpointOverride: r2EndpointOverride,
    fetch: fetchImpl,
  });
}
