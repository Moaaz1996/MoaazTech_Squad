import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';

import type { AiProvider } from '@/modules/privacy';

/**
 * AI SDK model instances for the owner's own connections (ADR-010). Provider packages are called directly
 * with the owner's key: no hosted gateway sees prompts. Only this module turns a decrypted key into a model.
 */
export interface ModelTarget {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string | null;
  modelId: string;
}

export interface ModelHttp {
  fetch: typeof fetch;
  /** Test-only origin replacing provider origins (e2e fakes); undefined in every deployment. */
  upstreamOrigin?: string;
}

/** Builds a model for one call. Tests replace this factory with mock models. */
export type ModelFactory = (target: ModelTarget, http: ModelHttp) => LanguageModel;

const BASE_URLS: Record<Exclude<AiProvider, 'openai_compatible'>, string> = {
  anthropic: 'https://api.anthropic.com/v1',
  openai: 'https://api.openai.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
};

/** Provider base URL, rewritten to the fake upstream in e2e (same scheme as the key test and model list). */
export function baseUrlFor(
  target: Pick<ModelTarget, 'provider' | 'baseUrl'>,
  upstreamOrigin?: string,
): string {
  if (target.provider === 'openai_compatible') {
    if (!target.baseUrl) throw new Error('baseUrl required');
    return target.baseUrl.replace(/\/+$/, '');
  }
  const base = BASE_URLS[target.provider];
  if (!upstreamOrigin) return base;
  return `${upstreamOrigin}/${target.provider}${new URL(base).pathname}`;
}

export const createLanguageModel: ModelFactory = (target, http) => {
  const baseURL = baseUrlFor(target, http.upstreamOrigin);
  const common = { apiKey: target.apiKey, baseURL, fetch: http.fetch };
  switch (target.provider) {
    case 'anthropic':
      return createAnthropic(common)(target.modelId);
    case 'openai':
      // Chat Completions: the same streaming format as every OpenAI-compatible provider.
      return createOpenAI(common).chat(target.modelId);
    case 'google':
      return createGoogleGenerativeAI(common)(target.modelId);
    case 'groq':
    case 'openrouter':
    case 'openai_compatible':
      return createOpenAICompatible({ ...common, name: target.provider, includeUsage: true }).chatModel(
        target.modelId,
      );
  }
};
