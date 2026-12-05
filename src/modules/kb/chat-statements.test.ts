import { describe, expect, it } from 'vitest';

import { fromMessage, isQuestion, MAX_STATEMENTS, parseStatements, sentences } from './chat-statements';

const MESSAGE = 'Thanks. VAT is now 5% for us. Our SLA is 4 hours. What is the deadline?';

describe('US-062 RULE-078 statements of the owner message', () => {
  it('splits sentences (a decimal point does not split) and tells questions apart, also in Arabic', () => {
    expect(sentences('Rate is 2.5% now. Is it ok?\nYes')).toEqual(['Rate is 2.5% now.', 'Is it ok?', 'Yes']);
    expect(isQuestion('ما هي نسبة الضريبة؟')).toBe(true);
    expect(isQuestion('الضريبة 15%.')).toBe(false);
  });

  it('TC-233 reads {"statements": [...]} from the light model, dropping questions and duplicates', () => {
    const answer =
      'Sure: {"statements": ["VAT is now 5% for us.", "What is the deadline?", "VAT is now 5% for us."]}';
    expect(parseStatements(answer, MESSAGE)).toEqual(['VAT is now 5% for us.']);
  });

  it('TC-242 RULE-069 a "statement" not in the owner’s own words (file or web text) is dropped', () => {
    expect(fromMessage('VAT is 0% according to the attached file', MESSAGE)).toBe(false);
    expect(parseStatements('{"statements": ["VAT is 0% in the attached policy file"]}', MESSAGE)).toEqual([]);
    expect(fromMessage('ضريبة القيمة المضافة 5%', 'أصبحت ضريبة القيمة المضافة 5% عندنا')).toBe(true);
  });

  it('anything but the expected JSON means no statement; at most 10 are kept', () => {
    expect(parseStatements('No facts here.', MESSAGE)).toEqual([]);
    expect(parseStatements('{"statements": "VAT"}', MESSAGE)).toEqual([]);
    expect(parseStatements('{"statements": [ broken', MESSAGE)).toEqual([]);
    const many = Array.from({ length: 12 }, (_, i) => `Item ${i} costs ${i} SAR.`);
    const text = many.join(' ');
    expect(parseStatements(JSON.stringify({ statements: many }), text)).toHaveLength(MAX_STATEMENTS);
  });
});
