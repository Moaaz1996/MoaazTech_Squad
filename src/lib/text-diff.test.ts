import { describe, expect, it } from 'vitest';

import { lineDiff, MAX_DIFF_LINES } from './text-diff';

describe('FR-050 instruction differences', () => {
  it('US-047 marks removed and added lines and keeps common ones', () => {
    expect(
      lineDiff('Be brief.\nUse bullets.\nCite sources.', 'Be brief.\nUse tables.\nCite sources.'),
    ).toEqual([
      { kind: 'same', text: 'Be brief.' },
      { kind: 'removed', text: 'Use bullets.' },
      { kind: 'added', text: 'Use tables.' },
      { kind: 'same', text: 'Cite sources.' },
    ]);
  });

  it('handles Arabic text, identical texts, appended and removed tails', () => {
    expect(lineDiff('أجب باختصار', 'أجب باختصار')).toEqual([{ kind: 'same', text: 'أجب باختصار' }]);
    expect(lineDiff('a', 'a\nb')).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'added', text: 'b' },
    ]);
    expect(lineDiff('a\nb', 'a')).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'removed', text: 'b' },
    ]);
  });

  it('very long inputs are compared as whole texts', () => {
    const long = Array.from({ length: MAX_DIFF_LINES + 1 }, (_, i) => `l${i}`).join('\n');
    expect(lineDiff(long, long).every((l) => l.kind === 'same')).toBe(true);
    const changed = lineDiff(long, 'x');
    expect(changed.at(-1)).toEqual({ kind: 'added', text: 'x' });
    expect(changed.filter((l) => l.kind === 'removed')).toHaveLength(MAX_DIFF_LINES + 1);
  });
});
