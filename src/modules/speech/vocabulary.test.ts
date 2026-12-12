import { describe, expect, it } from 'vitest';

import {
  VOCABULARY_MAX_TOKENS,
  buildArabicHint,
  estimateTokens,
  isEchoOfHint,
  parseOwnerWords,
  type VocabularyAgent,
} from './vocabulary';

const BA: VocabularyAgent = {
  nameEn: 'Business Analyst',
  nameAr: 'محلل الأعمال',
  roleAr: 'محلل أعمال أول: المتطلبات وتحليل الفجوات.',
  aliases: ['BA', 'Analyst', 'محلل_الأعمال', 'محلل'],
};
const PM: VocabularyAgent = {
  nameEn: 'Product Manager',
  nameAr: 'مدير المنتج',
  roleAr: 'مدير منتج أول: استراتيجية المنتج.',
  aliases: ['PM', 'Product', 'مدير_المنتج'],
};

describe('US-018 TC-298 RULE-084 Arabic vocabulary hint', () => {
  it('orders product name, owner words, agent names, role titles, then English terms', () => {
    const { text } = buildArabicHint({ ownerWords: ['ساما', 'API'], agents: [BA, PM] });
    const parts = text.split('، ');
    expect(parts.slice(0, 4)).toEqual(['فريق معاذ', 'MoaazTech Squad', 'ساما', 'API']);
    expect(parts.indexOf('محلل الأعمال')).toBeLessThan(parts.indexOf('محلل أعمال أول'));
    expect(parts.indexOf('مدير منتج أول')).toBeLessThan(parts.indexOf('Business Analyst'));
    expect(parts.slice(-6)).toEqual([
      'Business Analyst',
      'BA',
      'Analyst',
      'Product Manager',
      'PM',
      'Product',
    ]);
  });

  it('role title is the text before the first colon; underscore Arabic aliases are not English terms', () => {
    const { text } = buildArabicHint({ agents: [PM] });
    expect(text).toContain('مدير منتج أول');
    expect(text).not.toContain('استراتيجية');
    expect(text).not.toContain('مدير_المنتج');
  });

  it('has no duplicates (case-insensitive) and keeps English words in English letters', () => {
    const { text } = buildArabicHint({ ownerWords: ['api', 'API', 'pm', 'مدير المنتج'], agents: [PM] });
    const parts = text.split('، ').map((p) => p.toLowerCase());
    expect(new Set(parts).size).toBe(parts.length);
    expect(text).toContain('api');
    expect(text).not.toContain('إيه بي');
  });

  it('works with no owner words and with no agents (EC-093)', () => {
    expect(buildArabicHint({ agents: [] }).text).toBe('فريق معاذ، MoaazTech Squad');
    expect(parseOwnerWords(undefined)).toEqual([]);
    expect(parseOwnerWords('')).toEqual([]);
  });

  it('parses owner words split by commas, Arabic commas and new lines', () => {
    expect(parseOwnerWords('ساما، API,  Vercel \n  Supabase ;')).toEqual([
      'ساما',
      'API',
      'Vercel',
      'Supabase',
    ]);
  });

  it('EC-093 stays within 224 tokens by dropping whole entries from the end', () => {
    const many = Array.from({ length: 200 }, (_, i) => `كلمة${'ب'.repeat(5)}${i}`);
    const hint = buildArabicHint({ ownerWords: many, agents: [BA, PM] });
    expect(hint.estimatedTokens).toBeLessThanOrEqual(VOCABULARY_MAX_TOKENS);
    expect(estimateTokens(hint.text)).toBeLessThanOrEqual(VOCABULARY_MAX_TOKENS);
    expect(hint.dropped).toBeGreaterThan(0);
    // Whole entries only: every part is one of the inputs, product name first, agents' words dropped first.
    const parts = hint.text.split('، ');
    expect(parts.slice(0, 3)).toEqual(['فريق معاذ', 'MoaazTech Squad', many[0]]);
    expect(parts.every((p) => p === 'فريق معاذ' || p === 'MoaazTech Squad' || many.includes(p))).toBe(true);
    expect(hint.text).not.toContain('محلل الأعمال');
  });
});

describe('US-018 TC-301 EC-094 echoed hint', () => {
  const hint = 'فريق معاذ، MoaazTech Squad، ساما، API، محلل الأعمال';
  it('treats the hint, or a long run of it, as not speech', () => {
    expect(isEchoOfHint(hint, hint)).toBe(true);
    expect(isEchoOfHint('فريق معاذ MoaazTech Squad ساما', hint)).toBe(true);
    expect(isEchoOfHint(`${hint}.`, hint)).toBe(true);
  });
  it('keeps real speech, even when it uses hint words', () => {
    expect(isEchoOfHint('ناقشنا الميزانية مع فريق معاذ يوم الخميس', hint)).toBe(false);
    expect(isEchoOfHint('فريق معاذ', hint)).toBe(false);
    expect(isEchoOfHint('', hint)).toBe(false);
  });
});
