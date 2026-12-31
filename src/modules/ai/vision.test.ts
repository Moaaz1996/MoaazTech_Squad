import { describe, expect, it } from 'vitest';

import { canReadImages } from './vision';

describe('RULE-073 vision-capable models', () => {
  it('US-019 TC-186 TC-187 decides from provider and model id; unknown models cannot read images', () => {
    expect(canReadImages('anthropic', 'claude-sonnet-4-5')).toBe(true);
    expect(canReadImages('openai', 'gpt-4o-mini')).toBe(true);
    expect(canReadImages('openai', 'gpt-3.5-turbo')).toBe(false);
    expect(canReadImages('google', 'gemini-2.5-flash')).toBe(true);
    expect(canReadImages('groq', 'llama-3.1-8b-instant')).toBe(false);
    expect(canReadImages('groq', 'meta-llama/llama-4-scout')).toBe(true);
    expect(canReadImages('groq', 'qwen/qwen3.8-27b')).toBe(true);
    expect(canReadImages('groq', 'openai/gpt-oss-120b')).toBe(false);
    expect(canReadImages('openrouter', 'qwen/qwen2.5-vl-72b')).toBe(true);
    expect(canReadImages('openai_compatible', 'fast-model-1')).toBe(false);
    expect(canReadImages('openai_compatible', 'vision-model-1')).toBe(true);
  });
});
