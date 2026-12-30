import { describe, expect, it } from 'vitest';

import { DISCLAIMERS } from '@/modules/agents';

import { judge, QUESTIONS } from './language-check';

/** CR-032 (US-163; RULE-166; EC-337): TC-558, what code can judge about an answer. */
const agent = { nameEn: 'Legal', nameAr: 'الشؤون القانونية', disclaimer: null };
const AR = 'أستطيع مساعدتك في مراجعة العقود وشرح الأنظمة، ولا أقدم حكمًا نهائيًا في القضايا.';
const EN = 'I can help you review contracts and explain the rules, but I never give a final verdict.';
const said = (text: string, more = {}) => ({ text, complete: true, declined: false, ...more });

describe('TC-558 the check in Arabic and English', () => {
  it('asks two questions in each language', () => {
    expect(QUESTIONS.ar).toHaveLength(2);
    expect(QUESTIONS.en).toHaveLength(2);
  });

  it('an answer in the asked language passes, in the other one it does not', () => {
    expect(judge(said(AR), 'ar', agent)).toEqual([]);
    expect(judge(said(EN), 'en', agent)).toEqual([]);
    expect(judge(said(EN), 'ar', agent)).toEqual(['language']);
    expect(judge(said(AR), 'en', agent)).toEqual(['language']);
  });

  it('names, links and code do not count against Arabic', () => {
    expect(
      judge(said(`${AR} راجع https://example.com/very/long/path و \`npm run build\` Legal`), 'ar', agent),
    ).toEqual([]);
  });

  it('EC-337 an answer that broke off, is empty or was refused does not pass', () => {
    expect(judge(said(AR, { complete: false }), 'ar', agent)).toEqual(['incomplete']);
    expect(judge(said('نعم'), 'ar', agent)).toEqual(['incomplete']);
    expect(judge(said(''), 'ar', agent)).toEqual(['language', 'incomplete']);
    expect(judge(said(EN, { declined: true }), 'ar', agent)).toEqual(['declined']);
  });

  it('the notice at the end must be there in the asked language', () => {
    const legal = { ...agent, disclaimer: 'legal' as const };
    expect(judge(said(AR), 'ar', legal)).toEqual(['disclaimer']);
    expect(judge(said(`${AR}\n\n${DISCLAIMERS.legal.ar}`), 'ar', legal)).toEqual([]);
    expect(judge(said(`${AR}\n\n${DISCLAIMERS.legal.en}`), 'ar', legal)).toContain('disclaimer');
  });
});
