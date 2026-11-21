import { describe, expect, it } from 'vitest';

import { fixedClock, systemClock } from './clock';

describe('clock', () => {
  it('fixed clock always returns the same instant, as a fresh object', () => {
    const clock = fixedClock('2026-11-21T09:00:00Z');
    const a = clock.now();
    a.setFullYear(2000);
    expect(clock.now().toISOString()).toBe('2026-11-21T09:00:00.000Z');
  });

  it('system clock returns the current time', () => {
    const before = Date.now();
    const now = systemClock.now().getTime();
    expect(now).toBeGreaterThanOrEqual(before);
    expect(now - before).toBeLessThan(1000);
  });
});
