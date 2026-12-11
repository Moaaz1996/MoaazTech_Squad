import { describe, expect, it } from 'vitest';

import { mentionOptions, type ChatAgent } from './chat-types';

const agent = {
  id: 'a1',
  slug: 'finance',
  nameEn: 'Finance',
  nameAr: 'المالية',
  roleEn: 'CFO',
  roleAr: 'مستشار مالي',
  aliases: ['CFO', 'Finance'],
  enabled: true,
} as unknown as ChatAgent;

describe('mentionOptions', () => {
  it('US-014 DEF-034 the @team row is one option whose label carries the @ once', () => {
    for (const [locale, word] of [
      ['en', 'team'],
      ['ar', 'الفريق'],
    ] as const) {
      const team = mentionOptions([agent], '', locale, 'All enabled agents').find((o) => o.key === 'team');
      expect(team).toEqual({ key: 'team', insert: word, label: `@${word}`, role: 'All enabled agents' });
    }
    expect(mentionOptions([agent], 'te', 'en', 'x').filter((o) => o.key === 'team')).toHaveLength(1);
  });

  it('US-014 matches an English alias in the Arabic list and keeps the Arabic name as the label', () => {
    const [first] = mentionOptions([agent], 'CF', 'ar', 'x');
    expect(first).toMatchObject({ key: 'a1', insert: 'CFO', label: 'المالية' });
  });
});
