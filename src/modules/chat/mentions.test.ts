import { describe, expect, it } from 'vitest';

import {
  editDistance,
  findMentionSites,
  resolveMentions,
  similarity,
  spellings,
  suggest,
  withoutMentions,
  type AgentEntry,
} from './mentions';

// Normalised forms as app.normalize_alias produces them (lower case, Arabic forms unified).
const AGENTS: AgentEntry[] = [
  { id: 'ba', enabled: true, norms: ['business analyst', 'محلل الاعمال', 'ba', 'analyst', 'محلل_الاعمال'] },
  { id: 'legal', enabled: true, norms: ['legal & compliance', 'legal', 'compliance'] },
  { id: 'finance', enabled: true, norms: ['finance', 'fin', 'cfo'] },
  { id: 'ux', enabled: false, norms: ['ux', 'design'] },
];

/** Stand-in for the database normaliser in pure tests (lower case + Arabic alef/hamza forms). */
function fakeNormalize(values: string[]): Map<string, string> {
  return new Map(
    values.map((v) => [v, v.toLowerCase().replace(/[أإآ]/gu, 'ا').replace(/\s+/gu, ' ').trim()]),
  );
}

function parse(text: string) {
  const sites = findMentionSites(text);
  return resolveMentions(sites, fakeNormalize(spellings(sites)), AGENTS);
}

describe('mention parsing (RULE-006)', () => {
  it('US-014 TC-042 alias, case and Arabic name (with spaces or underscores) match', () => {
    expect(parse('@ba hi')[0]).toMatchObject({ kind: 'agent', agentId: 'ba' });
    expect(parse('@BA, please')[0]).toMatchObject({ kind: 'agent', agentId: 'ba', mention: 'BA' });
    expect(parse('@محلل الأعمال ما رأيك؟')[0]).toMatchObject({ kind: 'agent', agentId: 'ba' });
    expect(parse('@محلل_الأعمال ما رأيك؟')[0]).toMatchObject({ kind: 'agent', agentId: 'ba' });
    expect(parse('@Business_Analyst go')[0]).toMatchObject({ kind: 'agent', agentId: 'ba' });
  });

  it('US-014 longest name wins: "@Legal & Compliance review" is one mention', () => {
    const [m] = parse('@Legal & Compliance review this');
    expect(m).toMatchObject({ kind: 'agent', agentId: 'legal', mention: 'Legal & Compliance' });
  });

  it('US-014 TC-043 order and duplicates are kept for the router; unknown and team are recognised', () => {
    expect(parse('@Legal @Finance @Lawyer @team').map((m) => [m.kind, m.agentId ?? m.mention])).toEqual([
      ['agent', 'legal'],
      ['agent', 'finance'],
      ['unknown', 'Lawyer'],
      ['team', 'team'],
    ]);
  });

  it('e-mail addresses and a lone "@" are not mentions', () => {
    expect(findMentionSites('mail sara@example.com or @ nobody')).toEqual([]);
  });

  it('US-013 TC-038 EC-052 the text without mentions', () => {
    const text = '  @BA   @Finance  ';
    expect(withoutMentions(text, parse(text)).trim()).toBe('');
    const other = '@BA list the steps';
    expect(withoutMentions(other, parse(other))).toBe(' list the steps');
  });
});

describe('suggestions (RULE-005)', () => {
  it('US-014 TC-044 "@Lawyer" suggests Legal; at most 3; disabled agents are not suggested', () => {
    expect(suggest('lawyer', AGENTS)[0]).toBe('legal');
    expect(suggest('a', AGENTS).length).toBeLessThanOrEqual(3);
    expect(suggest('ux', AGENTS)).not.toContain('ux');
    expect(suggest('zzzzzzzz', AGENTS)).toEqual([]);
  });

  it('edit distance and similarity', () => {
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('', 'abc')).toBe(3);
    expect(similarity('fin', 'finance')).toBeGreaterThan(similarity('fin', 'legal'));
    expect(similarity('', 'x')).toBe(0);
  });
});
