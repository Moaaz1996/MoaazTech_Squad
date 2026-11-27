import { describe, expect, it } from 'vitest';

import { parseCommand } from './commands';

describe('FR-048 quick commands on Telegram', () => {
  it('US-041 /start with a code (also /start@bot) and without', () => {
    expect(parseCommand('/start ab12cd34')).toEqual({ kind: 'start', code: 'AB12CD34' });
    expect(parseCommand('/start@MsqBot')).toEqual({ kind: 'start', code: null });
  });

  it('TC-182 reminders in English and Arabic, after mentions', () => {
    expect(parseCommand('remind me tomorrow 9am call the bank')).toEqual({
      kind: 'remind',
      text: 'remind me tomorrow 9am call the bank',
    });
    expect(parseCommand('@Coordinator remind me at 5')?.kind).toBe('remind');
    expect(parseCommand('ذكرني غدًا الساعة 9 بالاتصال بالبنك')?.kind).toBe('remind');
    expect(parseCommand('/remind tomorrow at 9 pay rent')).toEqual({
      kind: 'remind',
      text: 'remind me tomorrow at 9 pay rent',
    });
  });

  it('TC-103 notes and tasks need a colon (or the slash command)', () => {
    expect(parseCommand('note: call supplier about invoice 552')).toEqual({
      kind: 'note',
      body: 'call supplier about invoice 552',
    });
    expect(parseCommand('ملاحظة: الاتصال بالمورد')).toEqual({ kind: 'note', body: 'الاتصال بالمورد' });
    expect(parseCommand('note that the deadline moved')).toBeNull();
    expect(parseCommand('task: prepare the board pack')).toEqual({
      kind: 'task',
      title: 'prepare the board pack',
    });
    expect(parseCommand('مهمة: تجهيز العرض')).toEqual({ kind: 'task', title: 'تجهيز العرض' });
    expect(parseCommand('/task file VAT')).toEqual({ kind: 'task', title: 'file VAT' });
  });

  it('today and the report in both languages (TC-142)', () => {
    for (const t of ['today', '/today', "what's on today?", 'اليوم', 'ماذا لدي اليوم؟']) {
      expect(parseCommand(t)).toEqual({ kind: 'today' });
    }
    for (const t of ["send today's report", 'Send me todays report', '/report', 'أرسل تقرير اليوم']) {
      expect(parseCommand(t)).toEqual({ kind: 'report' });
    }
  });

  it('TC-088 "accept 1,3" and Arabic forms; TC-090 "reject 2"', () => {
    expect(parseCommand('accept 1,3')).toEqual({ kind: 'decide', decision: 'accept', numbers: [1, 3] });
    expect(parseCommand('accept 3 and 1')).toEqual({ kind: 'decide', decision: 'accept', numbers: [1, 3] });
    expect(parseCommand('reject 2')).toEqual({ kind: 'decide', decision: 'reject', numbers: [2] });
    expect(parseCommand('اقبل ١،٣')).toEqual({ kind: 'decide', decision: 'accept', numbers: [1, 3] });
    expect(parseCommand('ارفض 2 و 4')).toEqual({ kind: 'decide', decision: 'reject', numbers: [2, 4] });
    expect(parseCommand('accept all')).toEqual({ kind: 'decide', decision: 'accept', numbers: 'all' });
    expect(parseCommand('قبول الكل')).toEqual({ kind: 'decide', decision: 'accept', numbers: 'all' });
    expect(parseCommand('accept 0, 11')).toBeNull();
    expect(parseCommand('accept the offer from the vendor')).toBeNull();
  });

  it('FR-028 tracking request and help; plain questions are chat', () => {
    const track = parseCommand('@Legal track SAMA news every Monday');
    expect(track?.kind).toBe('track');
    expect(parseCommand('help')).toEqual({ kind: 'help' });
    expect(parseCommand('hello')).toBeNull();
    expect(parseCommand('@Finance summarise this month’s budget')).toBeNull();
    expect(parseCommand('   ')).toBeNull();
  });
});
