import type { AiProvider } from '@/modules/privacy';

import type { ModelInfo } from './models';

/**
 * Which listed models can chat, and which one to use when none is chosen (DEF-019; US-010, replaces the
 * DEV-30 "first model in the list" rule).
 *
 * Chat models: providers' model lists also contain speech-to-text, text-to-speech, embedding, image and
 * safety-classifier models. OpenRouter and Gemini say what a model outputs (`architecture.output_modalities`,
 * `supportedGenerationMethods`; handled in parseModels). Groq, OpenAI, Anthropic and OpenAI-compatible lists
 * do not, so those models are recognised by their documented id patterns (NON_CHAT below).
 *
 * Default model (no agent or light model set): a chat model that supports tool calling (web_search needs
 * it), chosen by capability, not alphabetically:
 *  1. the first of the provider's documented general-purpose tool-capable models that the list contains
 *     (PREFERRED below, in order);
 *  2. otherwise a model the provider reports as supporting tools (OpenRouter `supported_parameters`);
 *  3. otherwise the chat model with the largest context window that is not known to lack tools;
 *  4. otherwise the first chat model; never a non-chat model.
 */
const NON_CHAT: RegExp[] = [
  /whisper/u, // speech-to-text
  /transcri/u,
  /(^|[-/_ .])tts($|[-/_ .])/u, // text-to-speech
  /orpheus/u,
  /playai/u,
  /embed/u, // embeddings
  /rerank/u,
  /guard/u, // Llama Guard, Prompt Guard, GPT OSS Safeguard
  /safety/u,
  /moderation/u,
  /dall-e/u, // images, video, music
  /gpt-image/u,
  /imagen/u,
  /image-generation/u,
  /-image(-preview)?($| )/u,
  /native-audio/u,
  /(^|[-/])veo-/u,
  /lyria/u,
  /sora/u,
  /realtime/u, // audio-only sessions
  /(^|[-/])gpt-4o(-mini)?-audio/u,
  /(^|[-/])aqa$/u,
];

/** Chat models documented without tool calling. */
const NO_TOOLS: Partial<Record<AiProvider, RegExp[]>> = {
  groq: [/allam/u],
  google: [/^gemma/u],
  openai_compatible: [/allam/u],
};

/** Documented general-purpose, tool-capable chat models per provider, best default first. */
const PREFERRED: Partial<Record<AiProvider, RegExp[]>> = {
  groq: [
    /^openai\/gpt-oss-120b$/u,
    /^llama-3\.3-70b-versatile$/u,
    /^openai\/gpt-oss-20b$/u,
    /^moonshotai\/kimi-k2-instruct/u,
    /^qwen\/qwen3-32b$/u,
    /^meta-llama\/llama-4-(maverick|scout)/u,
    /^llama-3\.1-8b-instant$/u,
  ],
  openai: [/^gpt-4\.1-mini$/u, /^gpt-4o-mini$/u, /^gpt-5-mini$/u, /^gpt-4\.1$/u, /^gpt-4o$/u, /^gpt-5$/u],
  anthropic: [
    /^claude-sonnet-4/u,
    /^claude-3-7-sonnet/u,
    /^claude-haiku-4/u,
    /^claude-3-5-haiku/u,
    /^claude-3-5-sonnet/u,
    /^claude-opus-4/u,
    /^claude-/u,
  ],
  // DEF-039: families, not versions. Google closes a version to new keys and still lists it (Gemini 2.5, 2026).
  google: [
    /^gemini-[\d.]+-flash$/u,
    /^gemini-[\d.]+-flash-lite$/u,
    /^gemini-flash-latest$/u,
    /^gemini-[\d.]+-pro$/u,
  ],
  openrouter: [/^openai\/gpt-4o-mini$/u, /^google\/gemini-2\.5-flash$/u, /^anthropic\/claude-sonnet-4/u],
};

function key(model: Pick<ModelInfo, 'id' | 'name'>): string {
  return `${model.id} ${model.name}`.toLowerCase();
}

/** True for text chat models (not speech, TTS, embedding, image or guard/safety models). */
export function isChatModel(model: Pick<ModelInfo, 'id' | 'name'>): boolean {
  const k = key(model);
  return !NON_CHAT.some((p) => p.test(k));
}

export function chatModels<T extends Pick<ModelInfo, 'id' | 'name'>>(models: T[]): T[] {
  return models.filter(isChatModel);
}

/** Tool support from the provider's data, else from documented model families; null when unknown. */
export function toolSupport(
  provider: AiProvider,
  model: Pick<ModelInfo, 'id' | 'supportsTools'>,
): boolean | null {
  if (typeof model.supportsTools === 'boolean') return model.supportsTools;
  const id = model.id.toLowerCase();
  if (NO_TOOLS[provider]?.some((p) => p.test(id))) return false;
  if (provider === 'anthropic' && id.startsWith('claude-')) return true;
  if (PREFERRED[provider]?.some((p) => p.test(id))) return true;
  return null;
}

/** Gemini names carry the version ("gemini-3.8-flash"), so the newest of a family comes first. */
const newestFirst = (a: ModelInfo, b: ModelInfo) => b.id.localeCompare(a.id, 'en', { numeric: true });

/** The chat models for a connection without a chosen model, best first (rules above); empty when there is none. */
export function defaultModels(provider: AiProvider, models: ModelInfo[]): ModelInfo[] {
  const chat = chatModels(models);
  const usable = chat.filter((m) => toolSupport(provider, m) !== false);
  let families = (PREFERRED[provider] ?? []).map((pattern) =>
    usable.filter((m) => pattern.test(m.id.toLowerCase())),
  );
  if (provider === 'google') {
    // DEF-040: the newest Flash is often overloaded, and so are its neighbours: Flash-Lite is the second choice.
    const [flash = [], ...others] = families.map((family) => family.toSorted(newestFirst));
    const [lite = [], ...rest] = others;
    families = [flash.slice(0, 1), lite, flash.slice(1), ...rest];
  }
  const reported = usable.filter((m) => m.supportsTools === true);
  const largest = usable.toSorted((a, b) => (b.contextWindow ?? 0) - (a.contextWindow ?? 0));
  return [...new Set([...families.flat(), ...reported, ...largest, ...chat])];
}

/** The default chat model for a connection, or null when the list has no chat model. */
export function pickDefaultModel(provider: AiProvider, models: ModelInfo[]): ModelInfo | null {
  return defaultModels(provider, models)[0] ?? null;
}
