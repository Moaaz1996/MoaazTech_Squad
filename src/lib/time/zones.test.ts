import { describe, expect, it } from 'vitest';

import { DEFAULT_TIME_ZONE, formatDateTime, isValidTimeZone, supportedTimeZones } from './zones';

const instant = new Date('2026-11-21T18:00:00Z');

describe('time zones (US-052, RULE-057)', () => {
  it('validates IANA zones', () => {
    expect(isValidTimeZone('Asia/Riyadh')).toBe(true);
    expect(isValidTimeZone('Asia/Dubai')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('x'.repeat(65))).toBe(false);
    expect(supportedTimeZones()).toContain('Asia/Riyadh');
  });

  it('US-052 TC-161 default zone Asia/Riyadh, Gregorian date, digits 0-9 in both languages', () => {
    expect(DEFAULT_TIME_ZONE).toBe('Asia/Riyadh');
    const ar = formatDateTime(instant, 'ar', DEFAULT_TIME_ZONE);
    const en = formatDateTime(instant, 'en', DEFAULT_TIME_ZONE);
    for (const text of [ar, en]) {
      expect(text).toMatch(/2026/);
      expect(text).toMatch(/9:00|21:00/);
      expect(text).not.toMatch(/[٠-٩۰-۹]/);
    }
  });

  it('US-052 TC-162 the same instant shows one hour later in Asia/Dubai', () => {
    expect(formatDateTime(instant, 'en', 'Asia/Dubai')).toMatch(/10:00|22:00/);
  });
});
