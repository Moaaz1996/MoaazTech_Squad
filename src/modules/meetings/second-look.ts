import type { SpeechSegment } from '@/modules/ai';

/**
 * DEF-056: the speech model leaves out parts of a recording (quiet voices, several people at once) and sometimes writes one short sentence
 * for half a minute. The times of its sentences show where text is missing; those stretches are sent once more, in short pieces.
 */
export interface Stretch {
  from: number;
  to: number;
  /** What the first look wrote for this stretch: kept when the second one finds less. */
  lines: Line[];
}
/** What was said, with its time in seconds from the start of the part. */
export interface Line {
  from: number;
  to: number;
  text: string;
}

const MIN_STRETCH_SECONDS = 6;
/** Speech has 10 to 15 letters a second; far fewer over a long time means that something is missing. */
const MIN_LETTERS_PER_SECOND = 4;
const PIECE_SECONDS = 30;
export const MAX_PIECES = 5;

const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '').length;
export const textOf = (lines: { text: string }[]) =>
  lines
    .map((l) => l.text.trim())
    .filter(Boolean)
    .join(' ');

/** The usual test of this model for a sentence that it made up in silence. */
const invented = (s: SpeechSegment) => (s.noSpeechProb ?? 0) > 0.6 && (s.avgLogprob ?? 0) < -1;
/** Stricter for a stretch in which nothing was heard before. */
const doubtful = (s: SpeechSegment) => (s.noSpeechProb ?? 0) > 0.6 || (s.avgLogprob ?? 0) < -1;

export const heard = (segments: SpeechSegment[], strict = false) =>
  segments.filter((s) => !(strict ? doubtful(s) : invented(s)));

/** The sentences of a piece that begins `offset` seconds after the start of the part. */
export const linesOf = (segments: SpeechSegment[], offset = 0): Line[] =>
  segments.map((s) => ({ from: offset + s.start, to: offset + s.end, text: s.text.trim() }));

export const isStretch = (part: Line | Stretch): part is Stretch => 'lines' in part;

/** The recording in order: good text, and stretches to look at again. */
export function plan(segments: SpeechSegment[], seconds: number): (Line | Stretch)[] {
  const parts: (Line | Stretch)[] = [];
  let from = 0;
  let weak: Line[] = [];
  const close = (to: number) => {
    if (to - from >= MIN_STRETCH_SECONDS) parts.push({ from, to, lines: weak });
    else parts.push(...weak);
    weak = [];
  };
  for (const s of heard(segments)) {
    const length = s.end - s.start;
    if (length >= MIN_STRETCH_SECONDS && letters(s.text) < length * MIN_LETTERS_PER_SECOND) {
      weak.push(...linesOf([s]));
      continue;
    }
    close(s.start);
    parts.push(...linesOf([s]));
    from = Math.max(from, s.end);
  }
  close(seconds);
  return parts;
}

/** Pieces of about 30 seconds, longer when there would be more than five (the provider counts requests). */
export function pieces(stretches: Stretch[]): { stretch: Stretch; from: number; to: number }[] {
  const total = stretches.reduce((sum, s) => sum + s.to - s.from, 0);
  const longest = Math.max(PIECE_SECONDS, total / Math.max(MAX_PIECES - stretches.length + 1, 1));
  return stretches
    .toSorted((a, b) => b.to - b.from - (a.to - a.from))
    .flatMap((stretch) => {
      const count = Math.ceil((stretch.to - stretch.from) / longest);
      const step = (stretch.to - stretch.from) / count;
      return Array.from({ length: count }, (_, i) => ({
        stretch,
        from: stretch.from + i * step,
        to: stretch.from + (i + 1) * step,
      }));
    })
    .slice(0, MAX_PIECES);
}

/** The whole text again: for each stretch the look that found more. */
export function assemble(parts: (Line | Stretch)[], found: Map<Stretch, Line[]>): Line[] {
  return parts.flatMap((part) => {
    if (!isStretch(part)) return [part];
    const again = found.get(part) ?? [];
    return letters(textOf(again)) > letters(textOf(part.lines)) ? again : part.lines;
  });
}

/** RULE-184: one line for every minute; a sentence belongs to the one in which it begins. */
export const STEP_SECONDS = 60;
export interface TimedText {
  at: number;
  /** Empty: no speech was understood from here on, for a minute or more. */
  text: string;
}
export function timed(lines: Line[], seconds: number): TimedText[] {
  const rows: TimedText[] = [];
  let heardUntil = 0;
  const silence = (until: number) => {
    const next = (rows.at(-1)?.at ?? -STEP_SECONDS) + STEP_SECONDS;
    const at = Math.max(Math.ceil(heardUntil / STEP_SECONDS) * STEP_SECONDS, next);
    if (until - heardUntil >= STEP_SECONDS && at < until) rows.push({ at, text: '' });
  };
  for (const line of lines) {
    if (!line.text) continue;
    // Never before the line above it, whatever the speech service says.
    const at = Math.max(Math.floor(line.from / STEP_SECONDS) * STEP_SECONDS, rows.at(-1)?.at ?? 0);
    silence(at);
    const last = rows.at(-1);
    if (last?.at === at) last.text = textOf([last, line]);
    else rows.push({ at, text: line.text });
    heardUntil = Math.max(heardUntil, line.to);
  }
  silence(seconds);
  return rows;
}
