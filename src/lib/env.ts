import { z } from 'zod';

import { STORAGE_MAX_FILE_MB_MIN } from './storage/limits';
import { supabaseProjectRef } from './storage/supabase-endpoint';

/**
 * Server environment, validated once and failing fast on malformed values (project-structure.md §2, §7).
 * Variables used by later slices are optional here and become required in the slice that uses them.
 * Names only are documented in .env.example; values live in Vercel / GitHub secrets.
 */
const optionalString = z.string().min(1).optional();
const optionalUrl = z.url().optional();

const base64Key32 = z
  .string()
  .refine((value) => Buffer.from(value, 'base64').byteLength === 32, { message: 'must be 32 bytes, base64' });

/** S3 bucket naming rules (lower case, digits, dots and hyphens, 3–63 characters). */
const bucketName = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/u, { message: 'must be a valid bucket name' });

/** A host name with an optional port (`squad.example.com`, `localhost:3000`); lower case, no scheme or path. */
const hostName = z
  .string()
  .regex(/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?(:\d{1,5})?$/u, { message: 'must be a host name' });

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  NEXT_PUBLIC_APP_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: optionalString,
  SUPABASE_SECRET_KEY: optionalString,
  SUPABASE_JWT_SECRET: optionalString,
  DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, { message: 'must be a postgres:// URL' })
    .optional(),
  DIRECT_DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, { message: 'must be a postgres:// URL' })
    .optional(),
  // CR-020 C1 (ADR-022 §1, project-structure §7.1): role-specific connections. Unset = the DATABASE_URL connection
  // (the owner connection before the owner switches DATABASE_URL to `msq_app`; see staging-status.md).
  SYSTEM_DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, { message: 'must be a postgres:// URL' })
    .optional(),
  GLOBAL_DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, { message: 'must be a postgres:// URL' })
    .optional(),
  // CR-020 C3 (ADR-027 §2): the staff pages' own connection, role `msq_staff` (metadata views only). Unset = the
  // admin portal's account pages are closed as soon as DATABASE_URL is the tenant role (never a wider role instead).
  STAFF_DATABASE_URL: z
    .string()
    .regex(/^postgres(ql)?:\/\//, { message: 'must be a postgres:// URL' })
    .optional(),
  // CR-020 C3 (RULE-115, ADR-042 §1): the staff id of the platform owner. Owner powers need this id AND the role.
  PLATFORM_OWNER_STAFF_ID: z.uuid().optional(),
  // CR-020 C1 (ADR-038 §1): the customer host and the admin host (host names, no scheme). Both or neither; they
  // must differ. When set, the host guard answers 404 for any other host and for the other host's routes.
  APP_HOST: hostName.optional(),
  ADMIN_HOST: hostName.optional(),
  APP_KEK: base64Key32.optional(),
  APP_KEK_VERSION: z.coerce.number().int().positive().optional(),
  JOB_HMAC_SECRET: z.string().min(32).optional(),
  // Connections per server instance (small: serverless + transaction pooler). 1 for the e2e PGlite server.
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(20).default(3),
  // RULE-065 (CR-020, ADR-038 §2): 30 minutes without activity. On a deployment it may only be lowered.
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  // RULE-065 (CR-007 D-1, TD-057): maximum session length from sign-in. Keep 12 outside tests.
  SESSION_MAX_HOURS: z.coerce.number().int().positive().default(12),
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET: optionalString,
  R2_BACKUP_BUCKET: optionalString,
  // CR-008 (owner decision 2026-12-03): object storage provider. 'r2' keeps ADR-006; 'supabase' uses Supabase
  // Storage's S3 protocol on the same project (endpoint derived from NEXT_PUBLIC_SUPABASE_URL).
  STORAGE_PROVIDER: z.enum(['r2', 'supabase']).default('r2'),
  SUPABASE_STORAGE_S3_ACCESS_KEY_ID: optionalString,
  SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY: optionalString,
  SUPABASE_STORAGE_BUCKET: bucketName.optional(),
  SUPABASE_STORAGE_BACKUP_BUCKET: bucketName.optional(),
  // CR-008: per-file limit of the object store in MB (default 50 with Supabase Storage Free, none with R2).
  // At least 25 so documents (25 MB) and recorder chunks (5 MB) always fit.
  STORAGE_MAX_FILE_MB: z.coerce.number().int().min(STORAGE_MAX_FILE_MB_MIN).max(512_000).optional(),
  SUPABASE_STORAGE_REGION: z
    .string()
    .regex(/^(?:[a-z]{2}(?:-[a-z]+)+-\d|local)$/u, { message: 'must be a region such as eu-central-1' })
    .default('eu-central-1'),
  RESEND_API_KEY: optionalString,
  RESEND_WEBHOOK_SECRET: optionalString,
  /** CR-017 (C-15, API-123): Standard Webhooks secret of the Supabase Send Email Hook (`v1,whsec_<base64>`). */
  SUPABASE_AUTH_HOOK_SECRET: optionalString,
  EMAIL_FROM: optionalString,
  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_WEBHOOK_SECRET: optionalString,
  TELEGRAM_BOT_USERNAME: optionalString,
  // CR-036 (ADR-050): our app at Microsoft's bot service. All three or none; without them Teams cannot be opened.
  TEAMS_APP_ID: optionalString,
  TEAMS_APP_SECRET: optionalString,
  TEAMS_TENANT_ID: optionalString,
  // CR-035 (ADR-049): our apps at Microsoft and Google for calendars. Both values of one or none; without them it is not offered.
  MICROSOFT_APPS_CLIENT_ID: optionalString,
  MICROSOFT_APPS_CLIENT_SECRET: optionalString,
  GOOGLE_APPS_CLIENT_ID: optionalString,
  GOOGLE_APPS_CLIENT_SECRET: optionalString,
  // CR-015 (RULE-084): the owner's recurring Arabic words for the dictation vocabulary hint; optional, never logged.
  SPEECH_VOCABULARY_AR: optionalString,
  TAVILY_API_KEY: optionalString,
  BRAVE_SEARCH_API_KEY: optionalString,
  OPENROUTER_CALLBACK_URL: optionalUrl,
  SENTRY_DSN: optionalUrl,
  SENTRY_ENVIRONMENT: optionalString,
  // CR-020 C2 (ADR-039 §1): Cloudflare Turnstile, the sign-up bot check. Both or neither; without them sign-up is closed.
  TURNSTILE_SITE_KEY: optionalString,
  TURNSTILE_SECRET_KEY: optionalString,
  IP_HASH_SALT: z.string().min(16).optional(),
  TRANSFER_NOTICE_VERSION: z.coerce.number().int().positive().default(2), // RULE-012; 2 = with provider search (ADR-041)
  // Deployment marker set by Vercel ('production' | 'preview' | 'development').
  VERCEL_ENV: optionalString,
  // Test-only: local fake upstream servers for the Playwright suite. Refused on any Vercel deployment.
  E2E_FAKES: z.enum(['1']).optional(),
  E2E_FAKE_UPSTREAM_ORIGIN: optionalUrl,
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** RULE-065: the absolute session lifetime on any deployment is at most this many hours. */
export const SESSION_MAX_HOURS_CAP = 12;

/** RULE-065 (CR-020): the idle time-out on any deployment is at most this many minutes. */
export const SESSION_IDLE_MINUTES_CAP = 30;

/** CR-008: what a deployment using Supabase Storage must set (names only). */
export const SUPABASE_STORAGE_REQUIRED = [
  'SUPABASE_STORAGE_S3_ACCESS_KEY_ID',
  'SUPABASE_STORAGE_S3_SECRET_ACCESS_KEY',
  'SUPABASE_STORAGE_BUCKET',
] as const satisfies readonly (keyof ServerEnv)[];

/** Variables every deployed environment (Vercel preview or production) must set. */
export const DEPLOYMENT_REQUIRED = [
  'NEXT_PUBLIC_APP_URL',
  'NEXT_PUBLIC_SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'DATABASE_URL',
  'APP_KEK',
  'IP_HASH_SALT',
] as const satisfies readonly (keyof ServerEnv)[];

export class EnvError extends Error {
  constructor(readonly invalidNames: string[]) {
    // Only variable names are reported, never values.
    super(`Invalid environment variables: ${invalidNames.join(', ')}`);
    this.name = 'EnvError';
  }
}

/** Parses an environment object. Empty strings count as "not set". */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value !== ''),
  );
  const result = serverEnvSchema.safeParse(cleaned);
  if (!result.success) {
    const names = [...new Set(result.error.issues.map((issue) => String(issue.path[0] ?? '(root)')))].sort();
    throw new EnvError(names);
  }
  const env = result.data;
  if (env.VERCEL_ENV) {
    const missing = DEPLOYMENT_REQUIRED.filter((name) => env[name] === undefined);
    if (env.E2E_FAKES || env.E2E_FAKE_UPSTREAM_ORIGIN) missing.push('E2E_FAKES' as never);
    if (env.STORAGE_PROVIDER === 'supabase') {
      missing.push(...(SUPABASE_STORAGE_REQUIRED.filter((name) => env[name] === undefined) as never[]));
      // The storage host is derived from the hosted project URL (https://<ref>.supabase.co); never guessed.
      if (env.NEXT_PUBLIC_SUPABASE_URL && !supabaseProjectRef(env.NEXT_PUBLIC_SUPABASE_URL)) {
        missing.push('NEXT_PUBLIC_SUPABASE_URL' as never);
      }
    }
    if (missing.length > 0) throw new EnvError([...new Set(missing)].sort());
    // RULE-065 (CR-007 D-1): on a deployment the 12-hour maximum may only be lowered, never raised.
    // Tests raise it to run whole days on a test clock; they never set VERCEL_ENV.
    if (env.SESSION_MAX_HOURS > SESSION_MAX_HOURS_CAP) throw new EnvError(['SESSION_MAX_HOURS']);
    if (env.SESSION_IDLE_MINUTES > SESSION_IDLE_MINUTES_CAP) throw new EnvError(['SESSION_IDLE_MINUTES']);
  }
  // CR-020 C2 (ADR-039 §1): one key without the other would show a form that can never be sent.
  if ((env.TURNSTILE_SITE_KEY === undefined) !== (env.TURNSTILE_SECRET_KEY === undefined)) {
    throw new EnvError(['TURNSTILE_SECRET_KEY', 'TURNSTILE_SITE_KEY']);
  }
  // CR-020 C1 (ADR-038 §1): both hosts or neither, and never the same host.
  if (
    (env.APP_HOST === undefined) !== (env.ADMIN_HOST === undefined) ||
    (env.APP_HOST && env.APP_HOST === env.ADMIN_HOST)
  ) {
    throw new EnvError(['ADMIN_HOST', 'APP_HOST']);
  }
  // CR-020 C1 (ADR-022 §1): once the tenant connection is the RLS-bound `msq_app`, the system and login
  // connections must be set too; otherwise they would fall back to `msq_app` and the platform steps would fail.
  if (
    databaseUser(env.DATABASE_URL) === 'msq_app' &&
    (!env.SYSTEM_DATABASE_URL || !env.GLOBAL_DATABASE_URL)
  ) {
    throw new EnvError(['GLOBAL_DATABASE_URL', 'SYSTEM_DATABASE_URL']);
  }
  // CR-008: backups never share the live bucket.
  if (
    env.SUPABASE_STORAGE_BACKUP_BUCKET &&
    env.SUPABASE_STORAGE_BACKUP_BUCKET === env.SUPABASE_STORAGE_BUCKET
  ) {
    throw new EnvError(['SUPABASE_STORAGE_BACKUP_BUCKET']);
  }
  return env;
}

/** Fake upstream origin for the e2e suite, only when explicitly enabled and never on a deployment. */
export function e2eUpstreamOrigin(env: ServerEnv): string | undefined {
  if (env.E2E_FAKES !== '1' || env.VERCEL_ENV) return undefined;
  return env.E2E_FAKE_UPSTREAM_ORIGIN;
}

let cached: ServerEnv | undefined;

/** Validated process environment (cached). Server-only. */
export function serverEnv(): ServerEnv {
  cached ??= parseServerEnv(process.env);
  return cached;
}

/** For tests only: forget the cached environment. */
export function resetServerEnvCache(): void {
  cached = undefined;
}

/**
 * CR-020 C3: the connection of the staff pages. Only a missing role split (local, tests: one owner connection for
 * everything) falls back to DATABASE_URL; the tenant role is never used instead.
 */
export function staffDatabaseUrl(env: ServerEnv): string | undefined {
  if (env.STAFF_DATABASE_URL) return env.STAFF_DATABASE_URL;
  return databaseUser(env.DATABASE_URL) === 'msq_app' ? undefined : env.DATABASE_URL;
}

/** The database role of a connection string (`msq_app.<project-ref>` on the Supabase pooler → `msq_app`). */
function databaseUser(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return decodeURIComponent(new URL(url).username).split('.')[0] || undefined;
  } catch {
    return undefined;
  }
}
