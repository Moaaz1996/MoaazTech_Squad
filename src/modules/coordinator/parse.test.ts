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

  describe('DEF-024 relative times ("3 mins from now", «بعد ربع ساعة»)', () => {
    /** Minutes between NOW and the parsed instant (NOW is on a whole minute). */
    const minutes = (text: string, now = NOW, zone = ZONE) =>
      (Date.parse(parse(text, now, zone).at) - now.getTime()) / 60_000;

    it('TC-212 DEF-024 the staging phrase: "Test email from MoaazTech 3 mins from now"', () => {
      const r = parse('Test email from MoaazTech 3 mins from now');
      expect(r.at).toBe('2026-11-21T06:03:00.000Z');
      expect(r.relative).toBe(true);
      expect(r.ambiguous).toBe(false);
      expect(r.text).toBe('Test email from MoaazTech');
    });

    it('TC-212 DEF-024 English "in N …", "N … from now", "after N …" with every unit spelling', () => {
      for (const [text, mins] of [
        ['in 5 minutes call Sara', 5],
        ['in 1 minute call Sara', 1],
        ['in 10 mins call Sara', 10],
        ['in 10 min call Sara', 10],
        ['in 3 hours call Sara', 180],
        ['in 2 hrs call Sara', 120],
        ['in 1 hr call Sara', 60],
        ['in 2 days call Sara', 2880],
        ['in 1 day call Sara', 1440],
        ['in 1 week call Sara', 10080],
        ['call Sara 3 mins from now', 3],
        ['call Sara 2 hours from now', 120],
        ['call Sara 4 days from now', 5760],
        ['call Sara an hour from now', 60],
        ['call Sara after 20 minutes', 20],
        ['call Sara after 2 hours', 120],
        ['IN 15 MINUTES call Sara', 15],
      ] as const) {
        expect(minutes(text), text).toBe(mins);
        expect(parse(text).text, text).toBe('call Sara');
      }
    });

    it('TC-212 DEF-024 English word numbers and fractions', () => {
      expect(minutes('in five minutes stretch')).toBe(5);
      expect(minutes('in ten mins stretch')).toBe(10);
      expect(minutes('in twenty minutes stretch')).toBe(20);
      expect(minutes('in forty-five minutes stretch')).toBe(45);
      expect(minutes('in two hours stretch')).toBe(120);
      expect(minutes('in a minute stretch')).toBe(1);
      expect(minutes('in an hour stretch')).toBe(60);
      expect(minutes('in half an hour stretch')).toBe(30);
      expect(minutes('in a quarter of an hour stretch')).toBe(15);
      expect(minutes('in an hour and a half stretch')).toBe(90);
      expect(minutes('in a couple of hours stretch')).toBe(120);
      expect(minutes('three days from now stretch')).toBe(4320);
      expect(minutes('in 1.5 hours stretch')).toBe(90);
      expect(parse('in five minutes stretch').text).toBe('stretch');
    });

    it('TC-212 DEF-024 Arabic «بعد N دقائق/دقيقة/ساعة/ساعات/يوم/أيام», digits Western or Arabic-Indic', () => {
      for (const [text, mins] of [
        ['بعد 3 دقائق اتصل بسارة', 3],
        ['بعد ٣ دقائق اتصل بسارة', 3],
        ['بعد 1 دقيقة اتصل بسارة', 1],
        ['بعد 15 دقيقة اتصل بسارة', 15],
        ['بعد 3 ساعات اتصل بسارة', 180],
        ['بعد ١ ساعة اتصل بسارة', 60],
        ['بعد ساعة اتصل بسارة', 60],
        ['بعد 2 يوم اتصل بسارة', 2880],
        ['بعد 3 أيام اتصل بسارة', 4320],
        ['بعد 3 ايام اتصل بسارة', 4320],
        ['بعد يوم اتصل بسارة', 1440],
        ['بعد 10 دقايق اتصل بسارة', 10],
      ] as const) {
        expect(minutes(text), text).toBe(mins);
        expect(parse(text).text, text).toBe('اتصل بسارة');
      }
      expect(minutes('ذكرني بعد ۵ دقائق اتصل بسارة')).toBe(5);
      expect(parse('ذكرني بعد ۵ دقائق اتصل بسارة').text).toBe('اتصل بسارة');
    });

    it('TC-212 DEF-024 Arabic fractions, duals and word numbers: ربع ساعة، نص/نصف ساعة، ساعتين، خمس دقائق', () => {
      expect(minutes('بعد ربع ساعة اتصل')).toBe(15);
      expect(minutes('بعد نص ساعة اتصل')).toBe(30);
      expect(minutes('بعد نصف ساعة اتصل')).toBe(30);
      expect(minutes('بعد ساعتين اتصل')).toBe(120);
      expect(minutes('بعد دقيقتين اتصل')).toBe(2);
      expect(minutes('بعد يومين اتصل')).toBe(2880);
      expect(minutes('بعد ساعة ونص اتصل')).toBe(90);
      expect(minutes('بعد ساعة وربع اتصل')).toBe(75);
      expect(minutes('بعد ساعة إلا ربع اتصل')).toBe(45);
      expect(minutes('بعد خمس دقائق اتصل')).toBe(5);
      expect(minutes('بعد عشر دقائق اتصل')).toBe(10);
      expect(minutes('بعد ثلاث ساعات اتصل')).toBe(180);
      expect(minutes('بعد عشرين دقيقة اتصل')).toBe(20);
      expect(minutes('بعد أسبوع اتصل')).toBe(10080);
      expect(parse('ذكرني بعد ربع ساعة بالاتصال بالبنك').text).toBe('الاتصال بالبنك');
      // «بعد غد» is still "the day after tomorrow", not a relative time.
      expect(parse('بعد غد الساعة 9 صباحا اجتماع').relative).toBe(false);
    });

    it('TC-212 DEF-024 minutes and hours are elapsed time; days keep the wall-clock time across DST (time-zone safe)', () => {
      // Europe/Berlin leaves summer time on 2026-10-25 at 03:00 → 02:00.
      const before = new Date('2026-10-24T10:00:00Z'); // 12:00 CEST
      expect(parse('in 2 days bins', before, 'Europe/Berlin').at).toBe('2026-10-26T11:00:00.000Z'); // 12:00 CET
      const night = new Date('2026-10-25T00:30:00Z'); // 02:30 CEST
      expect(parse('in 3 hours bins', night, 'Europe/Berlin').at).toBe('2026-10-25T03:30:00.000Z');
      expect(parse('3 mins from now bins', night, 'Europe/Berlin').at).toBe('2026-10-25T00:33:00.000Z');
      // The same instant whatever the owner's zone; the interpretation shows it in that zone.
      for (const zone of ['Asia/Riyadh', 'America/New_York', 'Pacific/Chatham', 'UTC']) {
        expect(parse('in 30 minutes call', NOW, zone).at).toBe('2026-11-21T06:30:00.000Z');
      }
      // Seconds are dropped from "now": a reminder never fires before the asked delay minus a minute.
      const odd = new Date('2026-11-21T06:00:40Z');
      expect(parse('in 3 mins call', odd).at).toBe('2026-11-21T06:03:00.000Z');
    });

    it('DEF-024 words that are not a delay stay unparsed', () => {
      expect(
        parseReminderText('remind me in the morning about the minutes of the meeting', NOW, ZONE)?.relative ??
          false,
      ).toBe(false);
      expect(parseReminderText('after the holiday send the plan', NOW, ZONE)).toBeNull();
    });
  });
});
