import { describe, expect, it } from 'vitest';

import { assemble, MAX_PIECES, pieces, plan, type Stretch } from './second-look';

const seg = (start: number, end: number, text: string, noSpeechProb = 0.01, avgLogprob = -0.2) => ({
  start,
  end,
  text,
  noSpeechProb,
  avgLogprob,
});
const LONG = 'We agreed that the proposal goes out on Thursday and Sara checks the numbers.';
const stretches = (parts: (string | Stretch)[]) => parts.filter((p) => typeof p !== 'string');

describe('DEF-056 what the speech service left out', () => {
  it('finds the silence between sentences, before the first and after the last one', () => {
    const parts = plan([seg(10, 16, LONG), seg(16, 22, LONG), seg(60, 66, LONG)], 100);
    expect(stretches(parts).map((s) => [s.from, s.to])).toEqual([
      [0, 10],
      [22, 60],
      [66, 100],
    ]);
  });

  it('one short sentence for half a minute counts as missing; short answers and short breaks do not', () => {
    const parts = plan([seg(0, 30, 'Yes.'), seg(30, 36, LONG), seg(38, 39, 'No.')], 40);
    expect(parts).toEqual([{ from: 0, to: 30, text: 'Yes.' }, LONG, 'No.']);
  });

  it('leaves out a sentence that the model made up in silence', () => {
    expect(plan([seg(0, 5, LONG), seg(5, 9, 'Thank you.', 0.9, -1.4)], 9)).toEqual([LONG]);
  });

  it('sends at most five pieces, of about 30 seconds', () => {
    expect(pieces([{ from: 0, to: 70, text: '' }]).map((p) => Math.round(p.to - p.from))).toEqual([
      23, 23, 23,
    ]);
    const many = Array.from({ length: 9 }, (_, i) => ({ from: i * 30, to: i * 30 + 20, text: '' }));
    expect(pieces(many)).toHaveLength(MAX_PIECES);
    expect(pieces([{ from: 0, to: 300, text: '' }])).toHaveLength(MAX_PIECES);
    expect(pieces([])).toEqual([]);
  });

  it('keeps the order, and the first text when the second look found less', () => {
    const [a, b]: Stretch[] = [
      { from: 0, to: 30, text: 'Yes.' },
      { from: 36, to: 60, text: 'Good morning' },
    ];
    if (!a || !b) throw new Error('two stretches');
    const found = new Map([
      [a, ['Yes, I can', 'hear you now.']],
      [b, ['Ok']],
    ]);
    expect(assemble([a, LONG, b], found)).toBe(`Yes, I can hear you now. ${LONG} Good morning`);
  });
});
