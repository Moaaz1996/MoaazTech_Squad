import { describe, expect, it } from 'vitest';

import { assemble, isStretch, MAX_PIECES, pieces, plan, timed, type Line, type Stretch } from './second-look';

const seg = (start: number, end: number, text: string, noSpeechProb = 0.01, avgLogprob = -0.2) => ({
  start,
  end,
  text,
  noSpeechProb,
  avgLogprob,
});
const LONG = 'We agreed that the proposal goes out on Thursday and Sara checks the numbers.';
const stretches = (parts: (Line | Stretch)[]) => parts.filter(isStretch);
const line = (from: number, to: number, text: string): Line => ({ from, to, text });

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
    expect(parts).toEqual([
      { from: 0, to: 30, lines: [line(0, 30, 'Yes.')] },
      line(30, 36, LONG),
      line(38, 39, 'No.'),
    ]);
  });

  it('leaves out a sentence that the model made up in silence', () => {
    expect(plan([seg(0, 5, LONG), seg(5, 9, 'Thank you.', 0.9, -1.4)], 9)).toEqual([line(0, 5, LONG)]);
  });

  it('sends at most five pieces, of about 30 seconds', () => {
    expect(pieces([{ from: 0, to: 70, lines: [] }]).map((p) => Math.round(p.to - p.from))).toEqual([
      23, 23, 23,
    ]);
    const many = Array.from({ length: 9 }, (_, i) => ({ from: i * 30, to: i * 30 + 20, lines: [] }));
    expect(pieces(many)).toHaveLength(MAX_PIECES);
    expect(pieces([{ from: 0, to: 300, lines: [] }])).toHaveLength(MAX_PIECES);
    expect(pieces([])).toEqual([]);
  });

  it('keeps the order, and the first text when the second look found less', () => {
    const [a, b]: Stretch[] = [
      { from: 0, to: 30, lines: [line(0, 30, 'Yes.')] },
      { from: 36, to: 60, lines: [line(36, 60, 'Good morning')] },
    ];
    if (!a || !b) throw new Error('two stretches');
    const found = new Map([
      [a, [line(2, 9, 'Yes, I can'), line(9, 14, 'hear you now.')]],
      [b, [line(40, 41, 'Ok')]],
    ]);
    expect(assemble([a, line(30, 36, LONG), b], found).map((l) => l.text)).toEqual([
      'Yes, I can',
      'hear you now.',
      LONG,
      'Good morning',
    ]);
  });
});

describe('US-180 RULE-184 a time for every minute', () => {
  it('a sentence belongs to the minute in which it begins', () => {
    const said = [line(1, 9, 'One.'), line(55, 64, 'Two.'), line(65, 88, 'Three.'), line(121, 150, 'Four.')];
    expect(timed(said, 155)).toEqual([
      { at: 0, text: 'One. Two.' },
      { at: 60, text: 'Three.' },
      { at: 120, text: 'Four.' },
    ]);
  });

  it('a minute or more without speech is one row: at the start, between and at the end', () => {
    expect(timed([line(65, 70, 'One.'), line(200, 205, 'Two.')], 300)).toEqual([
      { at: 0, text: '' },
      { at: 60, text: 'One.' },
      { at: 120, text: '' },
      { at: 180, text: 'Two.' },
      { at: 240, text: '' },
    ]);
    expect(timed([line(0, 30, 'One.'), line(61, 65, 'Two.')], 100)).toHaveLength(2);
    expect(timed([], 90)).toEqual([{ at: 0, text: '' }]);
  });

  it('the times never go back or repeat, whatever the speech service says', () => {
    const rows = timed([line(60, 60, 'One.'), line(20, 22, 'Two.'), line(250, 251, 'Three.')], 260);
    expect(rows.map((r) => r.at)).toEqual([0, 60, 120, 240]);
    expect(rows[1]?.text).toBe('One. Two.');
  });
});
