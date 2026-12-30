/**
 * API-013 / NFR-007: external processors, what each receives and where (country only when the design
 * documents it; otherwise "unknown"). Built from configuration plus the owner's AI connections.
 * Text is resolved from the message catalogs (`processors.*`) so it is localised.
 */
export type ProcessorKey =
  | 'supabase'
  | 'vercel'
  | 'r2'
  | 'supabaseStorage'
  | 'resend'
  | 'sentry'
  | 'telegram'
  | 'teams'
  | 'microsoftApps'
  | 'googleApps'
  | 'tavily'
  | 'brave';

export interface ProcessorConfig {
  key: ProcessorKey;
  /** Whether the processor is in use in this deployment. */
  enabled: boolean;
  policyUrl?: string;
}

export function configuredProcessors(env: {
  STORAGE_PROVIDER?: string;
  R2_BUCKET?: string;
  SUPABASE_STORAGE_BUCKET?: string;
  RESEND_API_KEY?: string;
  SENTRY_DSN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TEAMS_APP_ID?: string;
  MICROSOFT_APPS_CLIENT_ID?: string;
  GOOGLE_APPS_CLIENT_ID?: string;
  TAVILY_API_KEY?: string;
  BRAVE_SEARCH_API_KEY?: string;
}): ProcessorConfig[] {
  return [
    { key: 'supabase', enabled: true },
    { key: 'vercel', enabled: true },
    // CR-008: only the storage provider in use is listed.
    { key: 'r2', enabled: env.STORAGE_PROVIDER !== 'supabase' && Boolean(env.R2_BUCKET) },
    {
      key: 'supabaseStorage',
      enabled: env.STORAGE_PROVIDER === 'supabase' && Boolean(env.SUPABASE_STORAGE_BUCKET),
    },
    { key: 'resend', enabled: Boolean(env.RESEND_API_KEY) },
    { key: 'sentry', enabled: Boolean(env.SENTRY_DSN) },
    { key: 'telegram', enabled: Boolean(env.TELEGRAM_BOT_TOKEN) },
    { key: 'teams', enabled: Boolean(env.TEAMS_APP_ID) },
    // CR-035: only the person's own accounts, when they connect them.
    { key: 'microsoftApps', enabled: Boolean(env.MICROSOFT_APPS_CLIENT_ID) },
    { key: 'googleApps', enabled: Boolean(env.GOOGLE_APPS_CLIENT_ID) },
    { key: 'tavily', enabled: Boolean(env.TAVILY_API_KEY) },
    { key: 'brave', enabled: Boolean(env.BRAVE_SEARCH_API_KEY) },
  ].filter((p) => p.enabled) as ProcessorConfig[];
}
