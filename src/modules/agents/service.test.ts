import { describe, expect, it } from 'vitest';

import { assertInstructions, charCount, slugBase } from './service';
import { createAgentSchema, updateAgentSchema } from './schemas';

describe('RULE-047 instruction length', () => {
  it('US-047 TC-150 8,000 characters are accepted and 8,001 are refused with INSTRUCTIONS_TOO_LONG', () => {
    expect(() => assertInstructions('a'.repeat(8000), 'text')).not.toThrow();
    expect(() => assertInstructions('a'.repeat(8001), 'text')).toThrowError(
      expect.objectContaining({ code: 'INSTRUCTIONS_TOO_LONG', status: 422, rule: 'RULE-047' }),
    );
  });

  it('US-047 TC-150 counts characters like Postgres (code points), so Arabic and emoji count once each', () => {
    expect(charCount('مرحبا')).toBe(5);
    expect(charCount('👍')).toBe(1);
    expect(() => assertInstructions('👍'.repeat(8000), 'text')).not.toThrow();
  });

  it('text of only spaces is a validation error on the given field', () => {
    expect(() => assertInstructions('   \n ', 'instructions')).toThrowError(
      expect.objectContaining({
        code: 'VALIDATION_FAILED',
        fieldErrors: [{ field: 'instructions', message: 'Instructions are empty.' }],
      }),
    );
  });
});

describe('slugs for custom agents', () => {
  it('are lower-case ASCII words joined by "-"; names without Latin letters get "agent"', () => {
    expect(slugBase('Marketing & Sales')).toBe('marketing-sales');
    expect(slugBase('Café Owner')).toBe('cafe-owner');
    expect(slugBase('التسويق')).toBe('agent');
    expect(slugBase('X')).toBe('agent');
    expect(slugBase('a'.repeat(60))).toHaveLength(40);
  });
});

describe('request schemas (API-027, API-029)', () => {
  const valid = {
    nameEn: 'Marketing',
    nameAr: 'التسويق',
    aliases: ['@Marketing'],
    roleEn: 'Marketing lead',
    roleAr: 'قائد التسويق',
    instructions: 'Plan campaigns.',
  };

  it('US-008 a leading "@" in an alias is removed; enabled defaults to true', () => {
    const parsed = createAgentSchema.parse(valid);
    expect(parsed.aliases).toEqual(['Marketing']);
    expect(parsed.enabled).toBe(true);
  });

  it('aliases follow ^[\\p{L}\\p{N}_]{1,40}$ (Arabic allowed, spaces and punctuation refused), 1..10 of them', () => {
    expect(createAgentSchema.safeParse({ ...valid, aliases: ['تسويق_رقمي'] }).success).toBe(true);
    expect(createAgentSchema.safeParse({ ...valid, aliases: ['two words'] }).success).toBe(false);
    expect(createAgentSchema.safeParse({ ...valid, aliases: [] }).success).toBe(false);
    expect(createAgentSchema.safeParse({ ...valid, aliases: Array(11).fill('a') }).success).toBe(false);
    expect(createAgentSchema.safeParse({ ...valid, aliases: ['a'.repeat(41)] }).success).toBe(false);
  });

  it('unknown members are refused; an update needs at least one member and accepts model null', () => {
    expect(createAgentSchema.safeParse({ ...valid, disclaimer: 'legal' }).success).toBe(false);
    expect(updateAgentSchema.safeParse({}).success).toBe(false);
    expect(updateAgentSchema.safeParse({ model: null }).success).toBe(true);
    expect(updateAgentSchema.safeParse({ isBuiltin: false }).success).toBe(false);
  });
});
