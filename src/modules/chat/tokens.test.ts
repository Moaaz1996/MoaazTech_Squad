import { describe, expect, it } from 'vitest';

import { titleFrom } from './service';
import { stepInstruction } from './engine';
import { signConfirmToken, signRealtimeToken, verifyConfirmToken } from './tokens';

const key = Buffer.alloc(32, 1);
const subject = {
  accountId: 'a',
  threadId: 't',
  content: '@team ideas',
  agentIds: ['x', 'y'],
  discuss: false,
};
const now = new Date('2026-11-22T10:00:00Z');

describe('confirmation tokens (RULE-003)', () => {
  it('US-016 TC-049 valid for the same message for 5 minutes only', () => {
    const token = signConfirmToken(key, subject, now);
    expect(verifyConfirmToken(key, token, { ...subject, agentIds: ['y', 'x'] }, now)).toBe(true);
    expect(verifyConfirmToken(key, token, subject, new Date(now.getTime() + 5 * 60_000))).toBe(false);
    expect(verifyConfirmToken(key, token, { ...subject, content: 'other' }, now)).toBe(false);
    expect(verifyConfirmToken(key, token, { ...subject, discuss: true }, now)).toBe(false);
    expect(verifyConfirmToken(Buffer.alloc(32, 2), token, subject, now)).toBe(false);
    expect(verifyConfirmToken(key, 'garbage', subject, now)).toBe(false);
    expect(verifyConfirmToken(key, `${token}x`, subject, now)).toBe(false);
    const [payload, sig] = token.split('.');
    expect(verifyConfirmToken(key, `${payload}A.${sig}`, subject, now)).toBe(false);
  });

  it('API-044 realtime token claims', () => {
    const { claims, expiresAt } = signRealtimeToken('s', { userId: 'u', topics: ['thread:*'], now });
    expect(claims).toMatchObject({ sub: 'u', role: 'msq_realtime', exp: claims.iat + 600 });
    expect(expiresAt.toISOString()).toBe('2026-11-22T10:10:00.000Z');
  });
});

describe('titles and discussion prompts', () => {
  it('US-011 TC-033 RULE-008 titles are the first 80 characters, spaces collapsed', () => {
    expect(titleFrom('  hello \n  world ')).toBe('hello world');
    expect(Array.from(titleFrom('ع'.repeat(200)))).toHaveLength(80);
  });

  it('US-017 EC-008 review and consolidation prompts ask for every disagreement; long answers are shortened', () => {
    const long = 'x'.repeat(5_000);
    expect(stepInstruction('multi', [], 'en')).toBe('');
    expect(stepInstruction('review', [{ name: 'PM', text: long }], 'en')).toContain('where you disagree');
    const consolidated = stepInstruction('consolidated', [{ name: 'PM', text: long }], 'ar');
    expect(consolidated).toContain('every disagreement');
    expect(consolidated).toContain('Arabic');
    expect(consolidated.length).toBeLessThan(2_000);
  });
});
