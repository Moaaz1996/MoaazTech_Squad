/**
 * API-013 / NFR-007: external processors, what each receives and where (country only when the design
 * documents it; otherwise "unknown"). Built from configuration plus the owner's AI connections.
 * Text is resolved from the message catalogs (`processors.*`) so it is localised.
 */
export type ProcessorKey =
  'supabase' | 'vercel' | 'r2' | 'resend' | 'sentry' | 'telegram' | 'tavily' | 'brave';

export interface ProcessorConfig {
  key: ProcessorKey;
  /** Whether the processor is in use in this deployment. */
  enabled: boolean;
  policyUrl?: string;
}

export function configuredProcessors(env: {
  R2_BUCKET?: string;
  RESEND_API_KEY?: string;
  SENTRY_DSN?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TAVILY_API_KEY?: string;
  BRAVE_SEARCH_API_KEY?: string;
}): ProcessorConfig[] {
  return [
    { key: 'supabase', enabled: true },
    { key: 'vercel', enabled: true },
    { key: 'r2', enabled: Boolean(env.R2_BUCKET) },
    { key: 'resend', enabled: Boolean(env.RESEND_API_KEY) },
    { key: 'sentry', enabled: Boolean(env.SENTRY_DSN) },
    { key: 'telegram', enabled: Boolean(env.TELEGRAM_BOT_TOKEN) },
    { key: 'tavily', enabled: Boolean(env.TAVILY_API_KEY) },
    { key: 'brave', enabled: Boolean(env.BRAVE_SEARCH_API_KEY) },
  ].filter((p) => p.enabled) as ProcessorConfig[];
}
