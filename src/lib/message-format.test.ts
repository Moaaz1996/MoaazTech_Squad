import { describe, expect, it } from 'vitest';

import { parseBlocks, parseInline } from './message-format';

describe('text of an answer (DEF-054)', () => {
  it('DEF-054 bold words, a list and a closing line, as the Coordinator writes them', () => {
    expect(
      parseBlocks(
        'I prepared a **meeting**:\n\n- **Title:** Test\n- **Place:** Riyadh\n\nPress **Confirm**.',
      ),
    ).toEqual([
      { kind: 'text', text: 'I prepared a **meeting**:' },
      {
        kind: 'list',
        items: [
          { marker: null, level: 0, text: '**Title:** Test' },
          { marker: null, level: 0, text: '**Place:** Riyadh' },
        ],
      },
      { kind: 'text', text: 'Press **Confirm**.' },
    ]);
    expect(parseInline('**Title:** Test')).toEqual([
      { kind: 'bold', text: 'Title:' },
      { kind: 'text', text: ' Test' },
    ]);
  });

  it('DEF-054 headings, numbers, deeper items, code and tables', () => {
    expect(parseBlocks('## Plan\n1. One\n   - Deeper\n2. Two\n```\na **b**\n\nc\n```')).toEqual([
      { kind: 'heading', text: 'Plan' },
      {
        kind: 'list',
        items: [
          { marker: '1.', level: 0, text: 'One' },
          { marker: null, level: 1, text: 'Deeper' },
          { marker: '2.', level: 0, text: 'Two' },
        ],
      },
      { kind: 'code', text: 'a **b**\n\nc' },
    ]);
    expect(parseBlocks('| Day | Time |\n|---|:-:|\n| Friday | 15:00<br>16:00 |')).toEqual([
      { kind: 'table', head: ['Day', 'Time'], rows: [['Friday', '15:00\n16:00']] },
    ]);
  });

  it('DEF-054 text that only looks like it stays as it is', () => {
    for (const text of [
      '2 * 3 * 4',
      '5*3 and 4*2',
      'open **bold',
      '-5 degrees',
      '#1 choice',
      'snake_case_name',
    ])
      expect(parseBlocks(text).flatMap((b) => ('text' in b ? parseInline(b.text) : []))).toEqual([
        { kind: 'text', text },
      ]);
    expect(parseBlocks('one\ntwo\n\nthree')).toEqual([
      { kind: 'text', text: 'one\ntwo' },
      { kind: 'text', text: 'three' },
    ]);
  });

  it('DEF-054 a link shows its real address', () => {
    expect(parseInline('see [our page](https://example.test/a)')).toEqual([
      { kind: 'text', text: 'see our page (https://example.test/a)' },
    ]);
  });
});
