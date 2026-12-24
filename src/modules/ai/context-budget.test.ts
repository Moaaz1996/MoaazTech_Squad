import { describe, expect, it } from 'vitest';

import { contextBudget, NFR012_INPUT_TOKENS } from './context-budget';

describe('DEF-022 NFR-012 context budget per request', () => {
  it('TC-209 DEF-022 Groq free tier: well under 6,000 input tokens, 2 lookups, a smaller reply cap', () => {
    expect(contextBudget({ provider: 'groq', contextWindow: 131_072 })).toEqual({
      inputTokens: 4_000,
      maxOutputTokens: 2_048,
      webTokens: 1_000,
      kbTokens: 1_000,
      documentTokens: 800,
      expertiseTokens: 800,
      maxLookups: 2,
    });
  });

  it('DEF-022 providers without tight per-minute limits keep the NFR-012 cap and RULE-015 5 lookups', () => {
    for (const provider of ['openai', 'anthropic', 'google', 'openrouter'] as const) {
      const b = contextBudget({ provider });
      expect(b.inputTokens).toBe(NFR012_INPUT_TOKENS);
      expect(b).toMatchObject({
        maxOutputTokens: 4_096,
        webTokens: 1_500,
        kbTokens: 2_000,
        expertiseTokens: 1_500,
        maxLookups: 5,
      });
    }
    expect(contextBudget({ provider: 'openai_compatible' })).toMatchObject({
      inputTokens: 6_000,
      maxLookups: 3,
    });
    expect(contextBudget(null).inputTokens).toBe(6_000);
  });

  it('DEF-022 a small context window shrinks the budget (ALLaM 4,096 tokens)', () => {
    const b = contextBudget({ provider: 'groq', contextWindow: 4_096 });
    expect(b.maxOutputTokens).toBe(1_024);
    expect(b.inputTokens).toBe(4_096 - 1_024 - 256);
    expect(b.inputTokens + b.maxOutputTokens).toBeLessThanOrEqual(4_096);
  });

  it('DEF-022 never exceeds NFR-012 and never drops below a usable minimum', () => {
    expect(contextBudget({ provider: 'anthropic', contextWindow: 1_000_000 }).inputTokens).toBe(8_000);
    expect(contextBudget({ provider: 'groq', contextWindow: 512 }).inputTokens).toBe(1_000);
  });
});
