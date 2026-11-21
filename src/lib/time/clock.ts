/**
 * Injected clock (project-structure.md §2 "Time"): domain code never calls `new Date()` directly,
 * so time-dependent rules (RULE-024, RULE-027, RULE-030 …) can be tested deterministically.
 */
export interface Clock {
  now(): Date;
}

export const systemClock: Clock = {
  now: () => new Date(),
};

/** A clock fixed at one instant, for tests. */
export function fixedClock(instant: Date | string): Clock {
  const value = new Date(instant);
  return { now: () => new Date(value) };
}
