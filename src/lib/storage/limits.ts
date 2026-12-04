/**
 * Per-file limit of the object store (CR-008). Supabase Storage's Free plan accepts at most 50 MB per file
 * (https://supabase.com/docs/guides/storage/uploads/file-limits), so with `STORAGE_PROVIDER=supabase` the limit is
 * 50 MB unless `STORAGE_MAX_FILE_MB` says otherwise; R2 has no limit below the app's own (documents 25 MB, uploaded
 * meeting files 300 MB, exports 512 MB), so nothing changes there. Oversize files are refused before any upload URL is
 * issued, and an export that would be larger fails with EXPORT_TOO_LARGE instead of producing a broken file.
 */
export const MB = 1024 * 1024;

/** Supabase Free plan maximum per file. */
export const SUPABASE_FREE_MAX_FILE_MB = 50;

/** The smallest allowed setting: documents (25 MB) and recorder chunks (5 MB) always fit. */
export const STORAGE_MAX_FILE_MB_MIN = 25;

/** The store's own per-file limit in bytes, or null when only the app's limits apply. */
export function storageMaxFileBytes(env: {
  STORAGE_PROVIDER?: string;
  STORAGE_MAX_FILE_MB?: number;
}): number | null {
  if (env.STORAGE_MAX_FILE_MB !== undefined) return env.STORAGE_MAX_FILE_MB * MB;
  return env.STORAGE_PROVIDER === 'supabase' ? SUPABASE_FREE_MAX_FILE_MB * MB : null;
}

/** The binding limit: the app's limit, lowered to the store's limit when that one is smaller. */
export function effectiveMaxBytes(appLimit: number, storageLimit: number | null | undefined): number {
  return typeof storageLimit === 'number' ? Math.min(appLimit, storageLimit) : appLimit;
}

/** Whole megabytes for messages (rounded down, so the stated limit is never more than the real one). */
export function toMb(bytes: number): number {
  return Math.floor(bytes / MB);
}
