import { describe, expect, it } from 'vitest';

import { chatModels, defaultModels, isChatModel, pickDefaultModel, toolSupport } from './model-catalog';
import { parseModels, type ModelInfo } from './models';

/** The Groq list the owner's free-tier key returned on 2026-11-30 (staging), as Groq's /models answers it. */
const GROQ_STAGING = {
  object: 'list',
  data: [
    { id: 'allam-2-7b', object: 'model', owned_by: 'SDAIA', active: true, context_window: 4096 },
    { id: 'canopylabs/orpheus-arabic-saudi', object: 'model', owned_by: 'Canopy Labs', context_window: 4000 },
    { id: 'canopylabs/orpheus-v1-english', object: 'model', owned_by: 'Canopy Labs', context_window: 4000 },
    { id: 'openai/gpt-oss-120b', object: 'model', owned_by: 'OpenAI', context_window: 131072 },
    { id: 'openai/gpt-oss-20b', object: 'model', owned_by: 'OpenAI', context_window: 131072 },
    { id: 'meta-llama/llama-prompt-guard-2-22m', object: 'model', owned_by: 'Meta', context_window: 512 },
    { id: 'meta-llama/llama-prompt-guard-2-86m', object: 'model', owned_by: 'Meta', context_window: 512 },
    { id: 'openai/gpt-oss-safeguard-20b', object: 'model', owned_by: 'OpenAI', context_window: 131072 },
    { id: 'qwen/qwen3.8-27b', object: 'model', owned_by: 'Alibaba Cloud', context_window: 131072 },
    { id: 'whisper-large-v3', object: 'model', owned_by: 'OpenAI', context_window: 448 },
    { id: 'whisper-large-v3-turbo', object: 'model', owned_by: 'OpenAI', context_window: 448 },
  ],
};

const m = (id: string, extra: Partial<ModelInfo> = {}): ModelInfo => ({
  id,
  name: id,
  contextWindow: null,
  supportsTools: null,
  ...extra,
});

describe('DEF-019 US-010 chat models and the default model', () => {
  it('DEF-019 the Groq staging list keeps chat models only (no speech, TTS, guard or safety models)', () => {
    const chat = chatModels(parseModels('groq', GROQ_STAGING)).map((x) => x.id);
    expect(chat.sort()).toEqual([
      'allam-2-7b',
      'openai/gpt-oss-120b',
      'openai/gpt-oss-20b',
      'qwen/qwen3.8-27b',
    ]);
  });

  it('TC-208 DEF-019 the Groq default is GPT OSS 120B (tool calling), not ALLaM (first in the list, no tools)', () => {
    const models = parseModels('groq', GROQ_STAGING);
    expect(models[0]!.id).toBe('allam-2-7b'); // what DEV-30 picked
    expect(pickDefaultModel('groq', models)?.id).toBe('openai/gpt-oss-120b');
    expect(toolSupport('groq', m('allam-2-7b'))).toBe(false);
    expect(toolSupport('groq', m('openai/gpt-oss-120b'))).toBe(true);
    expect(toolSupport('groq', m('qwen/qwen3.8-27b'))).toBeNull();
  });

  it('DEF-019 recognises other providers’ non-chat models by documented id patterns', () => {
    for (const id of [
      'whisper-1',
      'gpt-4o-transcribe',
      'tts-1-hd',
      'gpt-4o-mini-tts',
      'text-embedding-3-small',
      'omni-moderation-latest',
      'dall-e-3',
      'gpt-image-1',
      'gpt-4o-realtime-preview',
      'gpt-4o-audio-preview',
      'gemini-2.5-flash-preview-tts',
      'gemini-embedding-001',
      'imagen-4.0-generate-001',
      'gemini-2.0-flash-preview-image-generation',
      'gemini-2.5-flash-native-audio-preview',
      'meta-llama/llama-guard-4-12b',
      'veo-3.0-generate-001',
    ]) {
      expect(isChatModel(m(id)), id).toBe(false);
    }
    for (const id of ['gpt-4.1-mini', 'claude-sonnet-4-5', 'gemini-2.5-flash', 'llama-3.3-70b-versatile']) {
      expect(isChatModel(m(id)), id).toBe(true);
    }
  });

  it('DEF-019 provider defaults follow the documented general-purpose order', () => {
    expect(
      pickDefaultModel('openai', [m('gpt-3.5-turbo'), m('gpt-4o'), m('gpt-4o-mini'), m('whisper-1')])?.id,
    ).toBe('gpt-4o-mini');
    expect(pickDefaultModel('anthropic', [m('claude-3-haiku-20240307'), m('claude-sonnet-4-5')])?.id).toBe(
      'claude-sonnet-4-5',
    );
    expect(
      pickDefaultModel('google', [m('gemma-3-27b-it'), m('gemini-2.5-pro'), m('gemini-2.5-flash')])?.id,
    ).toBe('gemini-2.5-flash');
  });

  it('DEF-039 the newest Gemini Flash comes first; Gemini 2.5, closed to new keys, comes after it', () => {
    const list = [
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-3.10-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-flash-latest',
      'gemma-4-31b-it',
    ].map((id) => m(id));
    expect(defaultModels('google', list).map((x) => x.id)).toEqual([
      'gemini-3.10-flash',
      'gemini-3.8-flash',
      'gemini-2.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-flash-latest',
      'gemini-2.5-pro',
      'gemma-4-31b-it',
    ]);
  });

  it('DEF-019 without a documented favourite: reported tool support, then the largest context window', () => {
    expect(
      pickDefaultModel('openrouter', [
        m('a/one', { supportsTools: false }),
        m('b/two', { supportsTools: true }),
      ])?.id,
    ).toBe('b/two');
    expect(
      pickDefaultModel('openai_compatible', [
        m('alpha', { contextWindow: 8_000 }),
        m('beta', { contextWindow: 32_000 }),
        m('allam-x', { contextWindow: 64_000 }),
      ])?.id,
    ).toBe('beta');
    expect(pickDefaultModel('groq', [m('allam-2-7b')])?.id).toBe('allam-2-7b'); // the only chat model
    expect(pickDefaultModel('groq', [m('whisper-large-v3')])).toBeNull(); // never a speech model
  });

  it('DEF-019 OpenRouter models that do not output text are not listed', () => {
    const parsed = parseModels('openrouter', {
      data: [
        {
          id: 'x/chat',
          name: 'Chat',
          architecture: { output_modalities: ['text'] },
          supported_parameters: ['tools'],
        },
        { id: 'x/image', name: 'Image', architecture: { output_modalities: ['image'] } },
        { id: 'x/old', name: 'Old' },
      ],
    });
    expect(parsed.map((x) => x.id)).toEqual(['x/chat', 'x/old']);
  });
});
