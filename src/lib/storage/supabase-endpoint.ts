/**
 * Supabase Storage S3 endpoint, derived from the project URL (ADR-006 alternative, owner decision 2026-12-03).
 * Dependency-free so the env validation, the CSP and the storage adapter all use the same rule.
 *
 * - Hosted project `https://<ref>.supabase.co` → `https://<ref>.storage.supabase.co/storage/v1/s3` (the direct storage
 *   hostname Supabase recommends for uploads).
 * - Local Supabase CLI or the e2e fake stack on a loopback `http://` origin → `<origin>/storage/v1/s3`.
 * - Anything else (custom domains, malformed URLs) → null: no endpoint is guessed.
 */
export const SUPABASE_S3_PATH = '/storage/v1/s3';

const HOSTED = /^([a-z0-9]{20})\.supabase\.co$/u;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

/** The 20-character project ref of a hosted project URL, or null. */
export function supabaseProjectRef(projectUrl: string | undefined): string | null {
  const url = parse(projectUrl);
  if (!url || url.protocol !== 'https:' || url.port || url.pathname !== '/') return null;
  return HOSTED.exec(url.hostname)?.[1] ?? null;
}

/** The S3 endpoint (origin + `/storage/v1/s3`, no bucket), or null when it cannot be derived safely. */
export function supabaseStorageEndpoint(projectUrl: string | undefined): string | null {
  const ref = supabaseProjectRef(projectUrl);
  if (ref) return `https://${ref}.storage.supabase.co${SUPABASE_S3_PATH}`;
  const url = parse(projectUrl);
  if (url && url.protocol === 'http:' && LOOPBACK.has(url.hostname))
    return `${url.origin}${SUPABASE_S3_PATH}`;
  return null;
}

/** The origin the browser talks to for presigned uploads and export downloads (CSP `connect-src`). */
export function supabaseStorageOrigin(projectUrl: string | undefined): string | null {
  const endpoint = supabaseStorageEndpoint(projectUrl);
  return endpoint ? new URL(endpoint).origin : null;
}

function parse(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
