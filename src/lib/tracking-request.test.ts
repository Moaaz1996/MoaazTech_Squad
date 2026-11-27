import { describe, expect, it } from 'vitest';

import { isTrackingRequest, parseTrackingRequest } from './tracking-request';

describe('tracking requests from chat (FR-028, PQ-3, RULE-032)', () => {
  it('TC-092 US-028 "@Legal track CMA announcements every day at 7am" → daily 07:00', () => {
    expect(parseTrackingRequest('@Legal track CMA announcements every day at 7am')).toEqual({
      mentions: ['Legal'],
      topic: 'CMA announcements',
      frequency: 'daily',
      weekdays: [],
      monthDay: null,
      localTime: '07:00',
      timeGuessed: false,
      frequencyGuessed: false,
    });
  });

  it('US-028 TC-199 "@Legal track SAMA news every Monday": weekly, the time is proposed for checking', () => {
    expect(parseTrackingRequest('@Legal track SAMA news every Monday')).toMatchObject({
      topic: 'SAMA news',
      frequency: 'weekly',
      weekdays: [1],
      localTime: '08:00',
      timeGuessed: true,
    });
    expect(
      parseTrackingRequest('@Legal please follow SAMA circulars weekly on Sunday and Wednesday at 08:30'),
    ).toMatchObject({
      topic: 'SAMA circulars',
      frequency: 'weekly',
      weekdays: [0, 3],
      localTime: '08:30',
    });
  });

  it('monthly requests and 12-hour times', () => {
    expect(
      parseTrackingRequest('@Finance monitor sukuk issuance every month on the 5th at 9:30 pm'),
    ).toMatchObject({
      topic: 'sukuk issuance',
      frequency: 'monthly',
      monthDay: 5,
      localTime: '21:30',
    });
    // Day 31 is read as written; the card and the API refuse it (RULE-026, TC-094).
    expect(parseTrackingRequest('@Finance track bank fees monthly on day 31')).toMatchObject({
      monthDay: 31,
    });
    expect(parseTrackingRequest('@Finance track gold prices')).toMatchObject({
      frequency: 'daily',
      frequencyGuessed: true,
      timeGuessed: true,
    });
  });

  it('Arabic requests with Arabic digits', () => {
    expect(parseTrackingRequest('@القانوني تابع تعاميم ساما كل يوم أحد الساعة ٨ صباحًا')).toMatchObject({
      mentions: ['القانوني'],
      topic: 'تعاميم ساما',
      frequency: 'weekly',
      weekdays: [0],
      localTime: '08:00',
    });
    expect(parseTrackingRequest('@المالية راقب أسعار الذهب يوميًا الساعة 7 مساءً')).toMatchObject({
      topic: 'أسعار الذهب',
      frequency: 'daily',
      localTime: '19:00',
    });
    expect(parseTrackingRequest('@المالية تابع رسوم البنوك كل شهر يوم 10')).toMatchObject({
      frequency: 'monthly',
      monthDay: 10,
    });
  });

  it('only "track / follow / تابع …" at the start (after mentions) is a tracking request', () => {
    expect(isTrackingRequest('@Legal track SAMA news daily')).toBe(true);
    expect(isTrackingRequest('تابع أخبار هيئة السوق المالية')).toBe(true);
    expect(isTrackingRequest('@Legal what does tracking mean?')).toBe(false);
    expect(isTrackingRequest('@Legal trackers are useful')).toBe(false);
    expect(parseTrackingRequest('@Legal track every day')).toBeNull();
    expect(parseTrackingRequest('hello')).toBeNull();
  });
});
