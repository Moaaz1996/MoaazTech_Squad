import { describe, expect, it } from 'vitest';

import {
  answerLanguage,
  majorityLanguage,
  paragraphDirection,
  paragraphs,
  splitLtrRuns,
  wordCounts,
} from './text-direction';

describe('answer language (RULE-055)', () => {
  it('US-051 TC-158 Arabic → ar, English → en', () => {
    expect(majorityLanguage('ما هي خطوات تحليل الفجوات؟', 'en')).toBe('ar');
    expect(majorityLanguage('What are the gap analysis steps?', 'ar')).toBe('en');
  });

  it('US-051 TC-159 EC-001 10 Arabic words + 3 English terms → Arabic', () => {
    const text = 'أريد خطة واضحة لمشروع جديد مع مراجعة شاملة قبل الإطلاق API SaaS MVP';
    expect(wordCounts(text)).toEqual({ arabic: 10, latin: 3 });
    expect(majorityLanguage(text, 'en')).toBe('ar');
  });

  it('US-051 ties and digits-only text use the fallback', () => {
    expect(majorityLanguage('hello مرحبا', 'ar')).toBe('ar');
    expect(majorityLanguage('2026 15', 'en')).toBe('en');
    expect(majorityLanguage('', 'ar')).toBe('ar');
  });

  it('US-051 TC-160 a fixed answer language wins', () => {
    expect(answerLanguage('en', 'مرحبا بكم جميعا', 'ar')).toBe('en');
    expect(answerLanguage('auto', 'مرحبا بكم جميعا', 'en')).toBe('ar');
  });
});

describe('paragraph direction (RULE-056, TC-157)', () => {
  it('US-050 TC-157 an Arabic paragraph with SAMA, a URL and 2026 is RTL with LTR runs', () => {
    const p = 'تطلب ساما من البنوك تقديم تقرير سنوي SAMA عبر https://sama.gov.sa/ar قبل 2026.';
    expect(paragraphDirection(p, 'en')).toBe('rtl');
    expect(
      splitLtrRuns(p)
        .filter((s) => s.ltr)
        .map((s) => s.text),
    ).toEqual(['https://sama.gov.sa/ar', '2026']);
  });

  it('keeps e-mail addresses, code and numbers LTR; English paragraphs are LTR', () => {
    expect(
      splitLtrRuns('راسل sara@example.com أو شغّل `npm test` بنسبة 15.5%')
        .filter((s) => s.ltr)
        .map((s) => s.text),
    ).toEqual(['sara@example.com', '`npm test`', '15.5']);
    expect(paragraphDirection('Use the API for this.', 'ar')).toBe('ltr');
    expect(splitLtrRuns('plain')).toEqual([{ text: 'plain', ltr: false }]);
  });

  it('splits paragraphs on blank lines', () => {
    expect(paragraphs('one\nline two\n\n\nسطر\n')).toEqual(['one\nline two', 'سطر']);
  });
});
