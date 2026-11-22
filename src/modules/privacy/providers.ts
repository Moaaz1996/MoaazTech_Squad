/**
 * AI providers that can receive the owner's content (RULE-012, RULE-061). Policy links are shown on the AI
 * settings page and in the data-transfer notice. They are configuration, reviewed by the owner
 * (progress.md open question OQ-1): links could not be fetched from the build environment.
 */
export const AI_PROVIDERS = [
  'anthropic',
  'openai',
  'google',
  'openrouter',
  'groq',
  'openai_compatible',
] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export interface ProviderInfo {
  displayName: string;
  /** Data-use / privacy policy for API customers; null when it depends on the endpoint. */
  policyUrl: string | null;
}

export const PROVIDER_INFO: Record<AiProvider, ProviderInfo> = {
  anthropic: {
    displayName: 'Anthropic (Claude)',
    policyUrl: 'https://www.anthropic.com/legal/commercial-terms',
  },
  openai: { displayName: 'OpenAI (GPT)', policyUrl: 'https://openai.com/enterprise-privacy/' },
  google: { displayName: 'Google (Gemini API)', policyUrl: 'https://ai.google.dev/gemini-api/terms' },
  openrouter: {
    displayName: 'OpenRouter',
    // Verified in phase 05 (search result): opting out of training in the OpenRouter privacy settings stops
    // routing to providers that may train on inputs.
    policyUrl: 'https://openrouter.ai/docs/guides/privacy/provider-logging',
  },
  groq: { displayName: 'Groq', policyUrl: 'https://groq.com/privacy-policy/' },
  openai_compatible: { displayName: 'OpenAI-compatible endpoint', policyUrl: null },
};

export function isAiProvider(value: string): value is AiProvider {
  return (AI_PROVIDERS as readonly string[]).includes(value);
}
