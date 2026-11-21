import { z } from 'zod';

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
  APP_KEK: base64Key32.optional(),
  APP_KEK_VERSION: z.coerce.number().int().positive().optional(),
  JOB_HMAC_SECRET: z.string().min(32).optional(),
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(60), // RULE-065
  R2_ACCOUNT_ID: optionalString,
  R2_ACCESS_KEY_ID: optionalString,
  R2_SECRET_ACCESS_KEY: optionalString,
  R2_BUCKET: optionalString,
  R2_BACKUP_BUCKET: optionalString,
  RESEND_API_KEY: optionalString,
  RESEND_WEBHOOK_SECRET: optionalString,
  EMAIL_FROM: optionalString,
  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_WEBHOOK_SECRET: optionalString,
  TELEGRAM_BOT_USERNAME: optionalString,
  TAVILY_API_KEY: optionalString,
  BRAVE_SEARCH_API_KEY: optionalString,
  OPENROUTER_CALLBACK_URL: optionalUrl,
  SENTRY_DSN: optionalUrl,
  SENTRY_ENVIRONMENT: optionalString,
  IP_HASH_SALT: z.string().min(16).optional(),
  TRANSFER_NOTICE_VERSION: z.coerce.number().int().positive().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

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
  return result.data;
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
