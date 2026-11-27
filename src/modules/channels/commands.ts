import { parseTrackingRequest, type TrackingRequest } from '@/lib/tracking-request';

/**
 * Coordinator quick commands on Telegram, in Arabic and English (FR-048): create a reminder, add a note, add a
 * task, list today's tasks and reminders, send today's report, accept / reject daily-report proposals by number
 * ("accept 1,3", «اقبل ١،٣»), and the tracking request card (FR-028). Pure parsing: nothing is stored here.
 * Anything else is a chat message (RULE-002 routing).
 */
export type QuickCommand =
  | { kind: 'start'; code: string | null }
  | { kind: 'help' }
  | { kind: 'remind'; text: string }
  | { kind: 'note'; body: string }
  | { kind: 'task'; title: string }
  | { kind: 'today' }
  | { kind: 'report' }
  | { kind: 'decide'; decision: 'accept' | 'reject'; numbers: number[] | 'all' }
  | { kind: 'track'; request: TrackingRequest };

/** RULE-022: proposals are numbered 1..10. */
const MAX_PROPOSAL_NUMBER = 10;

function westernDigits(text: string): string {
  return text
    .replace(/[٠-٩]/gu, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/gu, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** "/today@MyBot" → "/today"; trims and drops a final "?" / "؟" / "!" / ".". */
function clean(text: string): string {
  return text
    .trim()
    .replace(/^(\/\w+)@\w+/u, '$1')
    .replace(/[?؟!.]+$/u, '')
    .trim();
}

const REMIND =
  /^\s*(?:@\S+\s+)*(?:please\s+)?(?:remind me|set a reminder|ذكرني|ذكّرني|ذكرنى|فكرني)(?![\p{L}])/iu;
const NOTE = /^(?:\/note\s+|(?:note|ملاحظة|ملاحظه)\s*[:：]\s*)([\s\S]+)$/iu;
const TASK = /^(?:\/task\s+|(?:task|todo|to-do|مهمة|مهمه)\s*[:：]\s*)([\s\S]+)$/iu;
const TODAY =
  /^(?:\/today|\/agenda|today|agenda|what'?s on today|what is on today|اليوم|جدول اليوم|مهام اليوم|ما جدول اليوم|ماذا لدي اليوم|ماذا عندي اليوم)$/iu;
const REPORT =
  /^(?:\/report|(?:please\s+)?send(?: me)? today'?s report|today'?s report|daily report|send the daily report|(?:أرسل|ارسل|ارسلي|أرسلي)(?: لي)? تقرير اليوم|تقرير اليوم|التقرير اليومي)$/iu;
const DECIDE =
  /^(?:\/)?(accept|approve|reject|decline|اقبل|أقبل|قبول|وافق|موافق|ارفض|أرفض|رفض)\s+([\s\S]+)$/iu;
const ALL = /^(?:all|everything|الكل|الجميع|كل)$/iu;
const NUMBER_LIST = /^\d{1,2}(?:\s*(?:,|،|and|&|و)\s*\d{1,2}|\s+\d{1,2})*$/iu;

const REJECT_WORDS = new Set(['reject', 'decline', 'ارفض', 'أرفض', 'رفض']);

export function parseCommand(input: string): QuickCommand | null {
  const text = clean(westernDigits(input));
  if (text.length === 0) return null;

  const start = /^\/start(?:\s+(\S+))?$/iu.exec(text);
  if (start) return { kind: 'start', code: start[1] ? start[1].toUpperCase() : null };
  if (/^(?:\/help|help|مساعدة|\/commands)$/iu.test(text)) return { kind: 'help' };

  const slashRemind = /^\/remind\s+([\s\S]+)$/iu.exec(text);
  if (slashRemind) return { kind: 'remind', text: `remind me ${slashRemind[1]}` };
  if (REMIND.test(input)) return { kind: 'remind', text: input.trim() };

  const note = NOTE.exec(input.trim());
  if (note?.[1]?.trim()) return { kind: 'note', body: note[1].trim() };
  const task = TASK.exec(input.trim());
  if (task?.[1]?.trim()) return { kind: 'task', title: task[1].trim() };

  if (TODAY.test(text)) return { kind: 'today' };
  if (REPORT.test(text)) return { kind: 'report' };

  const decide = DECIDE.exec(text);
  if (decide) {
    const decision = REJECT_WORDS.has((decide[1] ?? '').toLowerCase()) ? 'reject' : 'accept';
    const rest = (decide[2] ?? '').trim();
    if (ALL.test(rest)) return { kind: 'decide', decision, numbers: 'all' };
    if (NUMBER_LIST.test(rest)) {
      const numbers = [...new Set((rest.match(/\d{1,2}/g) ?? []).map(Number))]
        .filter((n) => n >= 1 && n <= MAX_PROPOSAL_NUMBER)
        .sort((a, b) => a - b);
      if (numbers.length > 0) return { kind: 'decide', decision, numbers };
    }
  }

  const request = parseTrackingRequest(input);
  if (request) return { kind: 'track', request };
  return null;
}
