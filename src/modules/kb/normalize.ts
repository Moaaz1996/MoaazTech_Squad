import { createHash } from 'node:crypto';

/**
 * RULE-020 helpers: the normalised text used for the exact-duplicate hash, and the "same statement, different
 * number" test that flags a conflict without an AI call (e.g. "VAT in KSA is 15%" vs "VAT in KSA is 5%").
 */
export function normaliseText(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/gu, '') // Arabic diacritics and tatweel
    .replace(/[آأإٱ]/gu, 'ا') // alef forms
    .replace(/ى/gu, 'ي') // alef maqsura → ya
    .replace(/ة/gu, 'ه') // ta marbuta → ha
    .replace(/[٠-٩]/gu, (d) => String(d.charCodeAt(0) - 0x0660)) // Arabic-Indic digits
    .replace(/[^\p{L}\p{N}%.]+/gu, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function contentHash(text: string): string {
  return createHash('sha256').update(normaliseText(text)).digest('hex');
}

const NUMBER = /\d+(?:\.\d+)?%?/gu;

/** Same words, different numbers → the statements contradict each other. */
export function numbersConflict(a: string, b: string): boolean {
  const na = normaliseText(a);
  const nb = normaliseText(b);
  if (na === nb) return false;
  const shapeA = na.replace(NUMBER, '#');
  const shapeB = nb.replace(NUMBER, '#');
  if (shapeA !== shapeB || !shapeA.includes('#')) return false;
  return (na.match(NUMBER) ?? []).join(' ') !== (nb.match(NUMBER) ?? []).join(' ');
}

/** ≤ 300-character excerpt for KbCandidate. */
export function excerpt(text: string, max = 300): string {
  const chars = Array.from(text.replace(/\s+/gu, ' ').trim());
  return chars.length <= max ? chars.join('') : `${chars.slice(0, max - 1).join('')}…`;
}
