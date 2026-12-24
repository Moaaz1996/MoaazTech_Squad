import { describe, expect, it } from 'vitest';

import { catalogueAgentCreateSchema, catalogueAgentPatchSchema, cataloguePublishSchema } from './schemas';

const valid = {
  nameEn: 'Marketing',
  nameAr: 'التسويق',
  aliases: ['@Marketing'],
  roleEn: 'Marketing lead',
  roleAr: 'قائد التسويق',
  instructions: 'Plan campaigns.',
  reason: 'New agent',
};
const accepts = (over: object) => catalogueAgentCreateSchema.safeParse({ ...valid, ...over }).success;

describe('RULE-114 request schemas of the catalogue (API-188..190, 212)', () => {
  it('US-113 a leading "@" is removed; a new agent is for plans, without a notice, and goes to approval', () => {
    expect(catalogueAgentCreateSchema.parse(valid)).toMatchObject({
      aliases: ['Marketing'],
      visibility: 'all',
      disclaimer: null,
      submit: true,
    });
  });

  it('RULE-006 1 to 10 aliases of letters, numbers and _ (Arabic too), at most 40 characters', () => {
    expect(accepts({ aliases: ['تسويق_رقمي'] })).toBe(true);
    expect(accepts({ aliases: ['two words'] })).toBe(false);
    expect(accepts({ aliases: [] })).toBe(false);
    expect(accepts({ aliases: Array(11).fill('a') })).toBe(false);
    expect(accepts({ aliases: ['a'.repeat(41)] })).toBe(false);
  });

  it('unknown members and an unknown notice are refused', () => {
    expect(accepts({ disclaimer: 'legal' })).toBe(true);
    expect(accepts({ disclaimer: 'medical' })).toBe(false);
    expect(accepts({ enabled: true })).toBe(false);
  });

  it('SEC-065 publishing needs the revision that was read; a change needs something to change', () => {
    expect(cataloguePublishSchema.safeParse({ reason: 'ok' }).success).toBe(false);
    expect(catalogueAgentPatchSchema.safeParse({ reason: 'ok' }).success).toBe(false);
    expect(catalogueAgentPatchSchema.safeParse({ reason: 'ok', enabled: true }).success).toBe(true);
  });
});
