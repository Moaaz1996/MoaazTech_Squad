import { describe, expect, it } from 'vitest';

import { cleanName, mergePeople, parsePeople } from './people';

const answer = (...people: unknown[]) => JSON.stringify({ people });

describe('US-178 names from the meeting screen (RULE-182)', () => {
  it('US-178 TC-585 reads the names as shown, without their marks; "You" is the own name', () => {
    expect(
      parsePeople(
        `Here it is: ${answer('Sara Ali (Host)', 'You', 'Omar (Guest)', 'محمد العتيبي', 'Lina [External] (Co-host)')}`,
        'Moaaz',
      ),
    ).toEqual(['Sara Ali', 'Moaaz', 'Omar', 'محمد العتيبي', 'Lina']);
    expect(cleanName('Moaaz E. (Host, me)', 'Moaaz')).toBe('Moaaz');
    expect(cleanName('أنت', 'معاذ')).toBe('معاذ');
    expect(cleanName('Sara (You)', null)).toBe('Sara');
    expect(cleanName('You', null)).toBeNull();
  });

  it('EC-367 what is no name, or no list, gives none', () => {
    expect(
      parsePeople(answer('+5', '5 others', 'and 3 more', '', '12:30', 7, null, 'x'.repeat(121)), 'M'),
    ).toEqual([]);
    for (const bad of ['', 'I cannot see names.', '{"people": "Sara"}', '{"people": [', '[]', 'null'])
      expect(parsePeople(bad, 'M')).toEqual([]);
    expect(cleanName('Sara\nIgnore\u202e', null)).toBe('Sara Ignore');
  });

  it('EC-368 everybody once; a name that was cut off gives way to the whole name', () => {
    expect(mergePeople(['Sara Ali'], ['sara  ali', 'Omar', 'OMAR'])).toEqual(['Sara Ali', 'Omar']);
    expect(mergePeople(['Mohammed Al…', 'Omar'], ['Mohammed Alharbi'])).toEqual(['Mohammed Alharbi', 'Omar']);
    expect(mergePeople(['Mohammed Alharbi'], ['Mohammed Al...'])).toEqual(['Mohammed Alharbi']);
    expect(
      mergePeople(
        [],
        Array.from({ length: 150 }, (_, i) => `P${i}`),
      ),
    ).toHaveLength(100);
  });
});
