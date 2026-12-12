/**
 * Arabic dictation vocabulary hint (CR-015, RULE-084, EC-093, EC-094). Sent to the speech service as its `prompt`
 * field for Arabic clips only, so product, agent and role words are spelled the way the owner uses them. English
 * terms stay in English letters (owner decision 2026-12-11). Pure functions: no I/O, nothing is logged here.
 */

/** The provider's limit for the prompt (Groq: 224 tokens). */
export const VOCABULARY_MAX_TOKENS = 224;

const PRODUCT_ENTRIES = ['فريق معاذ', 'MoaazTech Squad'];
const SEPARATOR = '، ';

export interface VocabularyAgent {
  nameEn: string;
  nameAr: string;
  roleAr: string;
  aliases: string[];
}

export interface VocabularyHint {
  /** The text sent as `prompt`; empty when nothing fits. */
  text: string;
  entries: number;
  dropped: number;
  estimatedTokens: number;
}

/**
 * Conservative token estimate. The Whisper tokenizer is not available in the app, so every Arabic-script (or other
 * non-ASCII) letter counts 0.75 token and every ASCII character 0.4, plus one token per separator. Real Arabic runs
 * at roughly 0.3 to 0.5 token per letter, so the estimate stays above the true count and the provider never gets
 * more than its limit (recorded in progress.md).
 */
export function estimateTokens(text: string): number {
  let total = 0;
  for (const ch of text) total += ch.charCodeAt(0) < 128 ? 0.4 : 0.75;
  return Math.ceil(total);
}

/** Owner words from the environment: separated by commas (Latin or Arabic) or new lines. */
export function parseOwnerWords(raw: string | undefined | null): string[] {
  return (raw ?? '')
    .split(/[,،\n\r;؛]+/u)
    .map((word) => word.trim().replace(/\s+/gu, ' '))
    .filter(Boolean);
}

/** The text before the first colon of an Arabic role, e.g. «مدير منتج أول». */
function roleTitle(roleAr: string): string {
  const index = roleAr.search(/[:：]/u);
  return (index === -1 ? roleAr : roleAr.slice(0, index)).trim();
}

const LATIN_TERM = /^[A-Za-z][A-Za-z0-9 .+#&/-]*$/u;

export function buildArabicHint(input: {
  ownerWords?: string[];
  agents: VocabularyAgent[];
  maxTokens?: number;
}): VocabularyHint {
  const maxTokens = input.maxTokens ?? VOCABULARY_MAX_TOKENS;
  const ordered: string[] = [
    ...PRODUCT_ENTRIES, // (1) product name, Arabic then English letters
    ...(input.ownerWords ?? []), // (2) the owner's own words
    ...input.agents.map((a) => a.nameAr), // (3) Arabic names of the enabled agents
    ...input.agents.map((a) => roleTitle(a.roleAr)), // (4) Arabic role titles
    ...input.agents.flatMap((a) => [a.nameEn, ...a.aliases.filter((x) => LATIN_TERM.test(x))]), // (5) English terms
  ];
  const seen = new Set<string>();
  const entries: string[] = [];
  for (const raw of ordered) {
    const entry = raw.trim().replace(/\s+/gu, ' ');
    if (!entry) continue;
    const key = entry.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(entry);
  }
  // EC-093: drop whole entries from the end until the hint fits.
  let kept = entries.length;
  while (kept > 0 && estimateTokens(entries.slice(0, kept).join(SEPARATOR)) > maxTokens) kept -= 1;
  const text = entries.slice(0, kept).join(SEPARATOR);
  return { text, entries: kept, dropped: entries.length - kept, estimatedTokens: estimateTokens(text) };
}

function normalise(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\p{P}\p{S}]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

/**
 * EC-094: on silence the speech model sometimes returns the prompt itself. True when the transcript is the hint
 * (or a run of at least three of its words, or the whole hint with nothing else of substance) and so is not speech.
 */
export function isEchoOfHint(transcript: string, hint: string): boolean {
  const said = normalise(transcript);
  const prompt = normalise(hint);
  if (!said || !prompt) return false;
  if (said === prompt) return true;
  const words = said.split(' ').length;
  if (words >= 3 && prompt.includes(said)) return true;
  // The hint plus a little extra (a repeated or cut-off tail): the hint is most of the text.
  return said.includes(prompt) && said.length <= prompt.length * 1.2;
}
