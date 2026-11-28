import { describe, expect, it } from 'vitest';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { MEETING_FAILURE_CODES, meetingFailureKey } from './meeting-failure';

describe('TD-055 DEF-012 the meeting page names why a meeting failed', () => {
  it('every known failure code has its own text in English and Arabic', () => {
    for (const code of MEETING_FAILURE_CODES) {
      const key = meetingFailureKey(code);
      expect(key).toBe(`failure_${code}`);
      expect((en.meetings as Record<string, string>)[key], code).toBeTruthy();
      expect((ar.meetings as Record<string, string>)[key], code).toBeTruthy();
    }
  });

  it('an unknown or missing code falls back to a text that shows the code', () => {
    expect(meetingFailureKey('INTERNAL_ERROR')).toBe('failure_other');
    expect(meetingFailureKey(null)).toBe('failure_other');
    expect(en.meetings.failure_other).toContain('{code}');
    expect(ar.meetings.failure_other).toContain('{code}');
  });
});
