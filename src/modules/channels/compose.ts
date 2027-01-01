import { messagesFor } from '@/lib/i18n/messages';
import { formatDateTime } from '@/lib/time/zones';
import { DISCLAIMERS } from '@/modules/agents';
import type { CardEntry, DayCard } from '@/modules/coordinator';

import type { ChatChannel } from './types';

/**
 * Channel texts (RULE-045, RULE-058, RULE-014). Texts are composed in the app's Markdown subset; the transport
 * renders them for Telegram. Pure functions, unit tested.
 */
export type Lang = 'ar' | 'en';
export type BotKey = keyof ReturnType<typeof messagesFor>['telegramBot'];

/** ADR-012: answers longer than about 4,000 characters become a summary plus a link (Telegram allows 4,096). */
export const CHANNEL_TEXT_LIMIT = 4_000;
/** CR-036 (RULE-045): Teams takes long messages; answers are sent whole up to here. */
export const TEAMS_TEXT_LIMIT = 20_000;
/** RULE-045: the summary sent instead of a long answer has at most 1,000 characters. */
export const SUMMARY_MAX_CHARS = 1_000;
/** At most this many sources are listed in a message; more are linked. */
export const MAX_LISTED_SOURCES = 5;

export function text(lang: Lang, key: BotKey, params: Record<string, string | number> = {}): string {
  return fill(messagesFor(lang).telegramBot[key], params);
}

function fill(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  );
}

export type TeamsKey = keyof ReturnType<typeof messagesFor>['teamsBot'];

/** CR-036: the texts that are different in Teams; every other one is the same as on Telegram. */
export function teamsText(lang: Lang, key: TeamsKey, params: Record<string, string | number> = {}): string {
  return fill(messagesFor(lang).teamsBot[key], params);
}

export function channelMessage(
  channel: ChatChannel,
  lang: Lang,
  key: BotKey,
  params: Record<string, string | number> = {},
): string {
  return channel === 'teams' && key in messagesFor(lang).teamsBot
    ? teamsText(lang, key as TeamsKey, params)
    : text(lang, key, params);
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
  kind: 'web' | 'kb' | 'document' | 'expertise' | 'mail' | 'meeting';
  title: string;
  url: string | null;
  accessedAt: string | null;
}

/** RULE-014: "Sources:" with links and access dates, at most {@link MAX_LISTED_SOURCES}. */
export function sourcesBlock(lang: Lang, sources: SourceLine[]): string {
  if (sources.length === 0) return '';
  const lines = sources.slice(0, MAX_LISTED_SOURCES).map((s) => {
    const name = s.title.replace(/[[\]]/g, '').trim() || s.url || '—';
    const title = s.kind === 'expertise' ? text(lang, 'sourceExpertise', { agent: name }) : name;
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
  /** The longest text the channel gets whole. */
  limit?: number;
}): string {
  const { lang, header, body, disclaimer, sources, link, limit = CHANNEL_TEXT_LIMIT } = args;
  const tail = [args.note ?? '', disclaimer ?? ''].filter(Boolean).join('\n\n');
  const whole = [header, body, tail, sourcesBlock(lang, sources)].filter(Boolean).join('\n\n');
  if (charLength(whole) <= limit || !link) {
    return charLength(whole) <= limit ? whole : clipText(whole, limit);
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

/** A text of a person inside a message of the bot: no formatting, one line. */
function plainText(value: string, max: number): string {
  return clipText(value.replace(/[[\]()*_`~<>\s]+/gu, ' ').trim(), max);
}

/** FR-175: a place as the bot names it; a team's name is shown as plain text. */
export function placeName(lang: Lang, place: { account_type: string; name: string | null }): string {
  const name = plainText(place.name ?? '', 200);
  return place.account_type === 'individual' || !name ? messagesFor(lang).accounts.individual : name;
}

/** "1, 3" in the message language. */
export function list(lang: Lang, items: (string | number)[]): string {
  return items.map(String).join(text(lang, 'listJoin'));
}

/** RULE-191: the entry of a card as the channels show it; for a change also what was there before. */
export function dayCardText(lang: Lang, card: DayCard): string {
  const { dayCards: words } = messagesFor(lang);
  const show = (entry: CardEntry, between = '\n') =>
    [
      plainText(entry.title, 300),
      entry.at ? formatDateTime(new Date(entry.at), lang, card.timeZone) : words.noDate,
    ].join(between);
  if (!card.entry) return '';
  const details = card.entry.details ? plainText(card.entry.details, 300) : '';
  return [
    show(card.entry),
    details && details !== plainText(card.entry.title, 300) ? details : '',
    card.before ? `${words.before} ${show(card.before, ', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

const CALLBACK = /^(rm|pp|pr|ca|kq|sw|dc):([0-9a-f-]{36}):([a-z0-9]{1,9})$/u;

export type Callback =
  | { kind: 'rm'; id: string; choice: string }
  | { kind: 'pp'; id: string; choice: string }
  | { kind: 'pr'; id: string; choice: string }
  | { kind: 'ca'; id: string; choice: string }
  | { kind: 'kq'; id: string; choice: string }
  /** RULE-191: `y`, `x`, or `c` with the first 8 characters of the calendar. */
  | { kind: 'dc'; id: string; choice: string }
  /** FR-175: `ask` (id = the place now) or `go` (id = the place to go to). */
  | { kind: 'sw'; id: string; choice: string };

/** Button data: "<kind>:<uuid>:<choice>" (≤ 64 bytes, Telegram's limit). */
export function callbackData(kind: Callback['kind'], id: string, choice: string): string {
  return `${kind}:${id}:${choice}`;
}

export function parseCallback(data: string | null): Callback | null {
  const m = CALLBACK.exec(data ?? '');
  if (!m) return null;
  return { kind: m[1] as Callback['kind'], id: m[2] as string, choice: m[3] as string };
}

// --- Knowledge questions (CR-009, RULE-078, D-8) ----------------------------------------------------------------

export type KnowledgeChoice = 'keep_old' | 'use_new' | 'keep_both';

/** Button choice letters (callback data `kq:<card id>:<line><o|n|b>`, ≤ 42 bytes). */
const CHOICE_LETTER: Record<KnowledgeChoice, string> = { keep_old: 'o', use_new: 'n', keep_both: 'b' };
const CHOICE_KEY: Record<KnowledgeChoice, BotKey> = {
  keep_old: 'kqKeepOld',
  use_new: 'kqUseNew',
  keep_both: 'kqKeepBoth',
};
/** Quoted texts in a card line are shortened so a card of 5 lines stays one Telegram message. */
const QUOTE_CHARS = 300;

export interface CardLine {
  flag: 'duplicate' | 'conflict';
  existingText: string;
  newText: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  choice: KnowledgeChoice | null;
}

/** "1o" → line 0, keep_old; null for anything else. */
export function parseLineChoice(value: string): { line: number; choice: KnowledgeChoice } | null {
  const m = /^([0-4])([onb])$/u.exec(value);
  if (!m) return null;
  const choice = (Object.keys(CHOICE_LETTER) as KnowledgeChoice[]).find((c) => CHOICE_LETTER[c] === m[2]);
  return choice ? { line: Number(m[1]), choice } : null;
}

export function choiceLabel(lang: Lang, choice: KnowledgeChoice): string {
  return text(lang, CHOICE_KEY[choice]);
}

/**
 * RULE-078 (D-8) on Telegram: one message with every line of a reply's card; one row of three buttons per open
 * line; a decided line shows the choice, an expired one says so; more than 5 → how many wait on Suggestions.
 */
export function knowledgeCard(args: {
  lang: Lang;
  cardId: string;
  lines: CardLine[];
  more: number;
  link: string;
}): { text: string; buttons: { text: string; data: string }[][] } {
  const { lang, cardId, lines, more, link } = args;
  const quote = (value: string) => clipText(value.replace(/\s+/gu, ' '), QUOTE_CHARS);
  const body = lines.map((l, i) => {
    const ask = text(lang, l.flag === 'conflict' ? 'kqConflict' : 'kqDuplicate', {
      existing: quote(l.existingText),
    });
    const state =
      l.status === 'expired'
        ? text(lang, 'kqExpired')
        : l.choice && l.status !== 'pending'
          ? text(lang, 'kqDecided', { choice: choiceLabel(lang, l.choice) })
          : null;
    return [`${i + 1}. ${ask}`, text(lang, 'kqYouSaid', { new: quote(l.newText) }), state]
      .filter(Boolean)
      .join('\n');
  });
  const tail = more > 0 ? text(lang, 'kqMore', { count: more, link }) : '';
  const buttons = lines.flatMap((l, i) =>
    l.status === 'pending'
      ? [
          (Object.keys(CHOICE_LETTER) as KnowledgeChoice[]).map((c) => ({
            text: `${i + 1} · ${choiceLabel(lang, c)}`,
            data: callbackData('kq', cardId, `${i}${CHOICE_LETTER[c]}`),
          })),
        ]
      : [],
  );
  return {
    text: [`**${text(lang, 'kqTitle')}**`, ...body, tail].filter(Boolean).join('\n\n'),
    buttons,
  };
}
