import { describe, expect, it } from 'vitest';

import { updateAgentSchema } from './schemas';

describe('RULE-114 what a customer may change of an agent (API-029)', () => {
  it('US-010 the model and on or off; at least one of them, and null is the default model', () => {
    expect(updateAgentSchema.safeParse({ enabled: false }).success).toBe(true);
    expect(updateAgentSchema.safeParse({ model: null }).success).toBe(true);
    expect(updateAgentSchema.safeParse({}).success).toBe(false);
    expect(updateAgentSchema.safeParse({ isBuiltin: false }).success).toBe(false);
  });
});
