import type { AiProvider } from '@/modules/privacy';

/**
 * Per-request context budget (DEF-022; NFR-012, ADR-010 context budget). Free tiers limit the tokens of a
 * whole request per minute (Groq's free tier: 6,000 to 8,000 tokens per minute for most chat models, and a
 * multi-step web answer resends the request each step), so the budget is set per provider, keeps the
 * requested output small where limits are tight, and is tightened by the model's context window when the
 * provider lists it. Everything stays at or under NFR-012's 8,000 input tokens.
 *
 * | Provider          | Input tokens | Output cap | Web text | KB    | Documents | Lookups |
 * |-------------------|--------------|------------|----------|-------|-----------|---------|
 * | groq              | 4,000        | 2,048      | 1,000    | 1,000 | 800       | 2       |
 * | openai_compatible | 6,000        | 4,096      | 1,500    | 1,500 | 1,200     | 3       |
 * | others            | 8,000        | 4,096      | 1,500    | 2,000 | 1,500     | 5       |
 *
 * (Shares: web and KB 25 % of the input budget, documents and expertise 20 % each, each capped at the earlier fixed budget.)
 */
export interface ContextBudget {
  /** The whole request's input: system + history + question + knowledge + web results (estimated tokens). */
  inputTokens: number;
  /** Cap on the reply length requested from the provider. */
  maxOutputTokens: number;
  /** Total web-result text injected in one reply, over all lookups. */
  webTokens: number;
  kbTokens: number;
  documentTokens: number;
  /** ADR-044 §4: parts of the agent's expertise; they get what knowledge and documents leave free. */
  expertiseTokens: number;
  /** RULE-015 allows at most 5; smaller budgets allow fewer (each lookup resends the whole request). */
  maxLookups: number;
}

/** NFR-012: a single reply's input stays at or under 8,000 tokens. */
export const NFR012_INPUT_TOKENS = 8_000;
export const DEFAULT_OUTPUT_TOKENS = 4_096;

const PROVIDER_INPUT_TOKENS: Record<AiProvider, number> = {
  groq: 4_000,
  openai_compatible: 6_000,
  openrouter: NFR012_INPUT_TOKENS,
  openai: NFR012_INPUT_TOKENS,
  anthropic: NFR012_INPUT_TOKENS,
  google: NFR012_INPUT_TOKENS,
};

const PROVIDER_OUTPUT_TOKENS: Partial<Record<AiProvider, number>> = { groq: 2_048 };

/**
 * DEF-025, DEF-048: reply room for the light model, also when its answer is one word or a short list. Reasoning models (Groq
 * `openai/gpt-oss-20b`) spend output tokens on hidden reasoning first; with a small cap they use all of it and the answer is
 * empty, while the call counts as complete. Only what is used is metered.
 */
export const SHORT_ANSWER_OUTPUT_TOKENS = 1_024;

/** Room kept free in a small context window (tool definitions, message framing). */
const WINDOW_MARGIN = 256;
const MIN_INPUT_TOKENS = 1_000;

export function contextBudget(
  model: { provider: AiProvider; contextWindow?: number | null } | null,
): ContextBudget {
  let input = model ? PROVIDER_INPUT_TOKENS[model.provider] : 6_000;
  let output = (model && PROVIDER_OUTPUT_TOKENS[model.provider]) ?? DEFAULT_OUTPUT_TOKENS;
  const window = model?.contextWindow ?? null;
  if (window && window > 0) {
    output = Math.min(output, Math.max(256, Math.floor(window / 4)));
    input = Math.min(input, window - output - WINDOW_MARGIN);
  }
  input = Math.max(MIN_INPUT_TOKENS, Math.min(input, NFR012_INPUT_TOKENS));
  return {
    inputTokens: input,
    maxOutputTokens: output,
    webTokens: Math.min(1_500, Math.round(input * 0.25)),
    kbTokens: Math.min(2_000, Math.round(input * 0.25)),
    documentTokens: Math.min(1_500, Math.round(input * 0.2)),
    expertiseTokens: Math.min(1_500, Math.round(input * 0.2)),
    maxLookups: input >= NFR012_INPUT_TOKENS ? 5 : input >= 6_000 ? 3 : 2,
  };
}
