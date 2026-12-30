import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogle } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible, type MetadataExtractor } from '@ai-sdk/openai-compatible';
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
  /** The call uses the provider's own web search (ADR-041); OpenAI has it in the Responses API only. */
  providerSearch?: boolean;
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

/**
 * Provider metadata key under which a provider-reported call cost is passed to the gateway (DEF-006):
 * `providerMetadata[provider][REPORTED_COST_KEY]` = cost in USD (a number).
 */
export const REPORTED_COST_KEY = 'reportedCostUsd';

function usageCost(body: unknown): number | null {
  const cost = (body as { usage?: { cost?: unknown } } | null)?.usage?.cost;
  return typeof cost === 'number' && Number.isFinite(cost) && cost >= 0 ? cost : null;
}

/**
 * OpenRouter reports what each call cost in `usage.cost` (USD credits; the final stream chunk carries the
 * usage). DEF-006: it is passed on so the gateway can meter it when the owner has no price for the model.
 */
const openRouterCost: MetadataExtractor = {
  extractMetadata: async ({ parsedBody }) => {
    const cost = usageCost(parsedBody);
    return cost === null ? undefined : { openrouter: { [REPORTED_COST_KEY]: cost } };
  },
  createStreamExtractor: () => {
    let cost: number | null = null;
    return {
      processChunk(chunk) {
        cost = usageCost(chunk) ?? cost;
      },
      buildMetadata: () => (cost === null ? undefined : { openrouter: { [REPORTED_COST_KEY]: cost } }),
    };
  },
};

/**
 * DEF-047: Groq names the thinking of a model `reasoning`, in its answer and in the messages it gets back. The adapter sends
 * it back as `reasoning_content`, which Groq does not know: the step after a tool call was refused.
 */
function groqBody(body: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(body.messages)) return body;
  return {
    ...body,
    messages: (body.messages as Record<string, unknown>[]).map(({ reasoning_content, ...message }) =>
      reasoning_content === undefined ? message : { ...message, reasoning: reasoning_content },
    ),
  };
}

export const createLanguageModel: ModelFactory = (target, http) => {
  const baseURL = baseUrlFor(target, http.upstreamOrigin);
  const common = { apiKey: target.apiKey, baseURL, fetch: http.fetch };
  switch (target.provider) {
    case 'anthropic':
      return createAnthropic(common)(target.modelId);
    case 'openai':
      // Chat Completions: the same streaming format as every OpenAI-compatible provider.
      return target.providerSearch
        ? createOpenAI(common).responses(target.modelId)
        : createOpenAI(common).chat(target.modelId);
    case 'google':
      return createGoogle(common)(target.modelId);
    case 'openrouter':
      return createOpenAICompatible({
        ...common,
        name: target.provider,
        includeUsage: true,
        metadataExtractor: openRouterCost,
      }).chatModel(target.modelId);
    case 'groq':
      return createOpenAICompatible({
        ...common,
        name: target.provider,
        includeUsage: true,
        transformRequestBody: groqBody,
      }).chatModel(target.modelId);
    case 'openai_compatible':
      return createOpenAICompatible({ ...common, name: target.provider, includeUsage: true }).chatModel(
        target.modelId,
      );
  }
};
