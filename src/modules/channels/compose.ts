import { messagesFor } from '@/lib/i18n/messages';
import { DISCLAIMERS } from '@/modules/agents';

/**
 * Channel texts (RULE-045, RULE-058, RULE-014). Texts are composed in the app's Markdown subset; the transport
 * renders them for Telegram. Pure functions, unit tested.
 */
export type Lang = 'ar' | 'en';
export type BotKey = keyof ReturnType<typeof messagesFor>['telegramBot'];

/** ADR-012: answers longer than about 4,000 characters become a summary plus a link (Telegram allows 4,096). */
export const CHANNEL_TEXT_LIMIT = 4_000;
/** RULE-045: the summary sent instead of a long answer has at most 1,000 characters. */
export const SUMMARY_MAX_CHARS = 1_000;
/** At most this many sources are listed in a message; more are linked. */
export const MAX_LISTED_SOURCES = 5;

export function text(lang: Lang, key: BotKey, params: Record<string, string | number> = {}): string {
  return messagesFor(lang).telegramBot[key].replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  );
}

export function charLength(value: string): number {
  return Array.from(value).length;
}

/** Cuts text to at most `max` characters, preferring the end of a sentence or line, with "…". */
export function clipText(value: string, max: number): string {
  const chars = Array.from(value.trim());
  if (chars.length <= max) return chars.join('');
  const head = chars.slice(0, max - 1).join('');
  const boundary = Math.max(
    head.lastIndexOf('. '),
    head.lastIndexOf('.\n'),
    head.lastIndexOf('\n'),
    head.lastIndexOf('؟ '),
    head.lastIndexOf('! '),
  );
  const cut = boundary >= max * 0.5 ? head.slice(0, boundary + 1) : head;
  return `${cut.trimEnd()}…`;
}

/** The disclaimer an answer ends with (either language), and the answer without it. */
export function splitDisclaimer(
  answer: string,
  kind: 'legal' | 'finance' | 'hr' | null,
): { body: string; disclaimer: string | null } {
  const trimmed = answer.trimEnd();
  const kinds = kind ? [kind] : (['legal', 'finance', 'hr'] as const);
  for (const k of kinds) {
    for (const lang of ['ar', 'en'] as const) {
      const d = DISCLAIMERS[k][lang];
      if (trimmed.endsWith(d)) return { body: trimmed.slice(0, -d.length).trimEnd(), disclaimer: d };
    }
  }
  return { body: trimmed, disclaimer: null };
}

export interface SourceLine {
  kind: 'web' | 'kb' | 'document';
  title: string;
  url: string | null;
  accessedAt: string | null;
}

/** RULE-014: "Sources:" with links and access dates, at most {@link MAX_LISTED_SOURCES}. */
export function sourcesBlock(lang: Lang, sources: SourceLine[]): string {
  if (sources.length === 0) return '';
  const lines = sources.slice(0, MAX_LISTED_SOURCES).map((s) => {
    const title = s.title.replace(/[[\]]/g, '').trim() || s.url || '—';
    const label = s.url ? `[${title}](${s.url})` : title;
    const date = s.accessedAt ? ` (${text(lang, 'accessed', { date: s.accessedAt.slice(0, 10) })})` : '';
    return `- ${label}${date}`;
  });
  return `${text(lang, 'sources')}\n${lines.join('\n')}`;
}

/**
 * RULE-045 / EC-044: the text that goes to the channel. A text that fits is sent whole (with its sources);
 * a longer one becomes `header`, a summary of at most 1,000 characters, the disclaimer (RULE-058), the sources
 * as a link (RULE-014) and a link to the full answer.
 */
export function channelText(args: {
  lang: Lang;
  header: string;
  body: string;
  disclaimer: string | null;
  sources: SourceLine[];
  link: string | null;
  summary: string | null;
  note?: string | null;
}): string {
  const { lang, header, body, disclaimer, sources, link } = args;
  const tail = [args.note ?? '', disclaimer ?? ''].filter(Boolean).join('\n\n');
  const whole = [header, body, tail, sourcesBlock(lang, sources)].filter(Boolean).join('\n\n');
  if (charLength(whole) <= CHANNEL_TEXT_LIMIT || !link) {
    return charLength(whole) <= CHANNEL_TEXT_LIMIT ? whole : clipText(whole, CHANNEL_TEXT_LIMIT);
  }
  const summary = clipText(args.summary?.trim() || body, SUMMARY_MAX_CHARS);
  return [
    header,
    `${text(lang, 'summaryNote')}\n${summary}`,
    disclaimer ?? '',
    sources.length > 0 ? text(lang, 'sourcesLinked', { count: sources.length, link }) : '',
    text(lang, 'fullAnswer', { link }),
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** "1, 3" in the message language. */
export function list(lang: Lang, items: (string | number)[]): string {
  return items.map(String).join(text(lang, 'listJoin'));
}

const CALLBACK = /^(rm|pp|pr|ca):([0-9a-f-]{36}):([a-z0-9]{1,4})$/u;

export type Callback =
  | { kind: 'rm'; id: string; choice: string }
  | { kind: 'pp'; id: string; choice: string }
  | { kind: 'pr'; id: string; choice: string }
  | { kind: 'ca'; id: string; choice: string };

/** Button data: "<kind>:<uuid>:<choice>" (≤ 64 bytes, Telegram's limit). */
export function callbackData(kind: Callback['kind'], id: string, choice: string): string {
  return `${kind}:${id}:${choice}`;
}

export function parseCallback(data: string | null): Callback | null {
  const m = CALLBACK.exec(data ?? '');
  if (!m) return null;
  return { kind: m[1] as Callback['kind'], id: m[2] as string, choice: m[3] as string };
}
