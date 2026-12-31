import type { SpeechSegment } from '@/modules/ai';

/**
 * DEF-056: the speech model leaves out parts of a recording (quiet voices, several people at once) and sometimes writes one short sentence
 * for half a minute. The times of its sentences show where text is missing; those stretches are sent once more, in short pieces.
 */
export interface Stretch {
  from: number;
  to: number;
  /** What the first look wrote for this stretch: kept when the second one finds less. */
  text: string;
}

const MIN_STRETCH_SECONDS = 6;
/** Speech has 10 to 15 letters a second; far fewer over a long time means that something is missing. */
const MIN_LETTERS_PER_SECOND = 4;
const PIECE_SECONDS = 30;
export const MAX_PIECES = 5;

const letters = (text: string) => text.replace(/[^\p{L}\p{N}]/gu, '').length;
const join = (texts: string[]) =>
  texts
    .map((t) => t.trim())
    .filter(Boolean)
    .join(' ');

/** The usual test of this model for a sentence that it made up in silence. */
const invented = (s: SpeechSegment) => (s.noSpeechProb ?? 0) > 0.6 && (s.avgLogprob ?? 0) < -1;
/** Stricter for a stretch in which nothing was heard before. */
const doubtful = (s: SpeechSegment) => (s.noSpeechProb ?? 0) > 0.6 || (s.avgLogprob ?? 0) < -1;

export const heard = (segments: SpeechSegment[], strict = false) =>
  segments.filter((s) => !(strict ? doubtful(s) : invented(s)));

/** The recording in order: good text, and stretches to look at again. */
export function plan(segments: SpeechSegment[], seconds: number): (string | Stretch)[] {
  const parts: (string | Stretch)[] = [];
  let from = 0;
  let weak: string[] = [];
  const close = (to: number) => {
    if (to - from >= MIN_STRETCH_SECONDS) parts.push({ from, to, text: join(weak) });
    else if (weak.length > 0) parts.push(join(weak));
    weak = [];
  };
  for (const s of heard(segments)) {
    const length = s.end - s.start;
    if (length >= MIN_STRETCH_SECONDS && letters(s.text) < length * MIN_LETTERS_PER_SECOND) {
      weak.push(s.text);
      continue;
    }
    close(s.start);
    parts.push(s.text.trim());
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
export function assemble(parts: (string | Stretch)[], found: Map<Stretch, string[]>): string {
  return join(
    parts.map((part) => {
      if (typeof part === 'string') return part;
      const again = join(found.get(part) ?? []);
      return letters(again) > letters(part.text) ? again : part.text;
    }),
  );
}
