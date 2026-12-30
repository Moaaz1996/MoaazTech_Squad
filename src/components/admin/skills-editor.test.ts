import { describe, expect, it } from 'vitest';

import { skillKey } from './skills-editor';

/** CR-032 (US-161, RULE-164): the fixed name of a new skill. */
describe('TC-554 the fixed name of a skill', () => {
  it('comes from the English title, is short and is never used twice', () => {
    expect(skillKey('Review a contract!', [])).toBe('review-a-contract');
    expect(skillKey('Review a contract', ['review-a-contract'])).toBe('review-a-contract-2');
    expect(skillKey('مراجعة', [])).toBe('skill');
    expect(skillKey('a'.repeat(60), [])).toMatch(/^[a-z0-9][a-z0-9-]{0,39}$/);
  });
});
