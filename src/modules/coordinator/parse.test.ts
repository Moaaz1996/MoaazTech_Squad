import { describe, expect, it } from 'vitest';

import { describeInstant, normaliseInput, parseReminderText } from './parse';

const ZONE = 'Asia/Riyadh';
// Saturday 2026-11-21 09:00 in Riyadh.
const NOW = new Date('2026-11-21T06:00:00Z');

function parse(text: string, now = NOW, zone = ZONE) {
  const out = parseReminderText(text, now, zone);
  if (!out) throw new Error(`not parsed: ${text}`);
  return { ...out, at: out.at.toISOString(), alternatives: out.alternatives.map((a) => a.toISOString()) };
}

describe('US-033 reminder time parser (API-069, RULE-032)', () => {
  it('US-033 TC-105 "tomorrow at 09:00" is exact, text without the time phrase', () => {
    const r = parse('@Coordinator remind me tomorrow at 09:00 to call the bank');
    expect(r.at).toBe('2026-11-22T06:00:00.000Z');
    expect(r.ambiguous).toBe(false);
    expect(r.text).toBe('call the bank');
  });

  it('US-033 TC-106 "at 5" is ambiguous: today 17:00 first (EC-038)', () => {
    const r = parse('remind me at 5 to send the report');
    expect(r.at).toBe('2026-11-21T14:00:00.000Z');
    expect(r.ambiguous).toBe(true);
    expect(r.alternatives[0]).toBe('2026-11-22T02:00:00.000Z');
    expect(r.text).toBe('send the report');
  });

  it('US-033 TC-106 "next Friday" said on a Friday is ambiguous (EC-038)', () => {
    const friday = new Date('2026-11-27T06:00:00Z');
    const r = parse('next Friday at 10:00 review budget', friday);
    expect(r.at).toBe('2026-12-04T07:00:00.000Z');
    expect(r.ambiguous).toBe(true);
    const monday = parse('next Monday at 10:00 review budget');
    expect(monday.at).toBe('2026-11-23T07:00:00.000Z');
    expect(monday.ambiguous).toBe(false);
  });

  it('AM/PM, 24-hour clock, noon, relative times and dates', () => {
    expect(parse('tomorrow at 5pm pay rent').at).toBe('2026-11-22T14:00:00.000Z');
    expect(parse('today 17:30 gym').ambiguous).toBe(false);
    expect(parse('today 17:30 gym').at).toBe('2026-11-21T14:30:00.000Z');
    expect(parse('tomorrow at noon lunch').at).toBe('2026-11-22T09:00:00.000Z');
    expect(parse('in 2 hours stretch').at).toBe('2026-11-21T08:00:00.000Z');
    expect(parse('in 30 minutes call').relative).toBe(true);
    expect(parse('on 2026-12-01 at 08:15 renew licence').at).toBe('2026-12-01T05:15:00.000Z');
    expect(parse('tomorrow call mum').ambiguous).toBe(true); // date without a time → 09:00
    expect(parse('tomorrow call mum').at).toBe('2026-11-22T06:00:00.000Z');
    expect(parse('tonight at 8 movie').at).toBe('2026-11-21T17:00:00.000Z');
  });

  it('US-033 TC-107 a past time is recognised (the caller rejects it, RULE-030)', () => {
    const r = parse('yesterday at 17:00 call');
    expect(new Date(r.at) < NOW).toBe(true);
  });

  it('Arabic phrasing: tomorrow, hour words, morning/evening, relative, weekdays and Arabic digits', () => {
    const a = parse('ذكرني غدا الساعة 9 صباحا بالاتصال بالبنك');
    expect(a.at).toBe('2026-11-22T06:00:00.000Z');
    expect(a.ambiguous).toBe(false);
    expect(a.text).toBe('الاتصال بالبنك');
    expect(parse('ذكرني الساعة ٥ مساءً بإرسال التقرير').at).toBe('2026-11-21T14:00:00.000Z');
    expect(parse('ذكرني الساعة 5 بإرسال التقرير').ambiguous).toBe(true);
    expect(parse('بعد ساعتين اشرب الماء').at).toBe('2026-11-21T08:00:00.000Z');
    expect(parse('بعد 10 دقائق اتصل').at).toBe('2026-11-21T06:10:00.000Z');
    expect(parse('بعد نصف ساعة اتصل').at).toBe('2026-11-21T06:30:00.000Z');
    expect(parse('الاثنين القادم الساعة 10:00 اجتماع').at).toBe('2026-11-23T07:00:00.000Z');
    expect(parse('بكرة الساعة 3 ونص العصر').at).toBe('2026-11-22T12:30:00.000Z');
    expect(normaliseInput('٠١٢٣ ۴۵')).toBe('0123 45');
  });

  it('DST zones: tomorrow 09:00 in Europe/Berlin across the October change', () => {
    const r = parse('tomorrow at 09:00 bins', new Date('2026-10-24T10:00:00Z'), 'Europe/Berlin');
    expect(r.at).toBe('2026-10-25T08:00:00.000Z');
  });

  it('returns null when no time is recognised (the light model is asked)', () => {
    expect(parseReminderText('remind me about the budget sometime', NOW, ZONE)).toBeNull();
  });

  it('describes the interpretation in the owner language', () => {
    expect(describeInstant(new Date('2026-11-21T14:00:00Z'), NOW, ZONE, 'en')).toBe(
      'Today 17:00 (Asia/Riyadh)',
    );
    expect(describeInstant(new Date('2026-11-22T06:00:00Z'), NOW, ZONE, 'ar')).toBe(
      'غدًا 09:00 (Asia/Riyadh)',
    );
    expect(describeInstant(new Date('2026-11-27T06:00:00Z'), NOW, ZONE, 'en')).toMatch(/Fri.*2026 09:00/);
  });
});
