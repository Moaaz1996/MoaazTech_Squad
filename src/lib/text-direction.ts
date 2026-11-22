/**
 * Language and text direction helpers (RULE-055, RULE-056, EC-001). Shared by the chat module (answer
 * language) and the chat UI (per-paragraph direction, LTR runs for links, e-mails, numbers and code).
 */
export type Language = 'ar' | 'en';
export type Direction = 'rtl' | 'ltr';

// Arabic script blocks (Arabic, Supplement, Extended-A, Presentation Forms A/B).
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;
const LATIN = /[A-Za-z\u00C0-\u024F]/u;

/** Words per script: a word counts as Arabic or Latin by the letters it contains (digits count as neither). */
export function wordCounts(text: string): { arabic: number; latin: number } {
  let arabic = 0;
  let latin = 0;
  for (const word of text.split(/\s+/u)) {
    if (!word) continue;
    if (ARABIC.test(word)) arabic += 1;
    else if (LATIN.test(word)) latin += 1;
  }
  return { arabic, latin };
}

/**
 * RULE-055: the language with the most words; `fallback` when there are no words or a tie.
 * EC-001: "mostly Arabic with some English terms" → Arabic.
 */
export function majorityLanguage(text: string, fallback: Language): Language {
  const { arabic, latin } = wordCounts(text);
  if (arabic > latin) return 'ar';
  if (latin > arabic) return 'en';
  return fallback;
}

/** RULE-055: a fixed answer language overrides detection. */
export function answerLanguage(setting: 'auto' | Language, text: string, fallback: Language): Language {
  return setting === 'auto' ? majorityLanguage(text, fallback) : setting;
}

/** RULE-056: each paragraph takes the direction of its majority script (UI language on a tie). */
export function paragraphDirection(paragraph: string, uiLanguage: Language): Direction {
  return majorityLanguage(paragraph, uiLanguage) === 'ar' ? 'rtl' : 'ltr';
}

export interface Segment {
  text: string;
  /** Links, e-mail addresses, numbers and inline code always display left-to-right (RULE-056). */
  ltr: boolean;
}

const LTR_RUN =
  /(https?:\/\/[^\s<>()]+[^\s<>().,;:!?،؛؟]|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|`[^`\n]+`|[+-]?\d[\d.,:/%-]*\d|\d)/gu;

/** Splits a paragraph into plain text and runs that must stay LTR inside an RTL paragraph. */
export function splitLtrRuns(paragraph: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const match of paragraph.matchAll(LTR_RUN)) {
    const start = match.index;
    if (start > last) out.push({ text: paragraph.slice(last, start), ltr: false });
    out.push({ text: match[0], ltr: true });
    last = start + match[0].length;
  }
  if (last < paragraph.length) out.push({ text: paragraph.slice(last), ltr: false });
  return out;
}

/** Paragraphs separated by blank lines (single line breaks stay inside the paragraph). */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/u)
    .map((p) => p.replace(/^\n+|\n+$/gu, ''))
    .filter((p) => p.trim().length > 0);
}
