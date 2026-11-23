/**
 * RULE-013, FR-018, ADR-009: a web search query is a short text written for the search (≤ 200 characters). It
 * must never carry uploaded-document text, Knowledge Base content or keys. The guard runs on every query the
 * model asks for, before anything leaves the app.
 */
export const MAX_QUERY_CHARS = 200;
/** Word sequences of this length shared with private text mean copied content. */
const SHINGLE_WORDS = 4;

export type GuardResult =
  { ok: true; query: string } | { ok: false; reason: 'EMPTY' | 'TOO_LONG' | 'PRIVATE_TEXT' };

const words = (text: string): string[] =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu) ?? [];

function shingles(list: string[], size: number): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + size <= list.length; i++) out.add(list.slice(i, i + size).join(' '));
  return out;
}

/** Key-like strings (API keys, tokens): long runs of letters and digits mixed, or known key prefixes. */
const KEY_LIKE =
  /\b(?:sk|pk|rk|xox[abp]|ghp|gho|AKIA)[-_]?[A-Za-z0-9_-]{8,}\b|\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{24,}\b/gu;

/** Identifier-like tokens (contain a digit, at least 6 characters), e.g. contract numbers or markers. */
const IDENTIFIER = /[\p{L}\p{N}_-]*\d[\p{L}\p{N}_-]*/gu;

export interface GuardInput {
  query: string;
  /** Uploaded-document and KB text given to the model for this reply. */
  privateTexts: string[];
  /** The owner's own question: words the owner typed may be searched for. */
  ownerText: string;
}

export function guardQuery(input: GuardInput): GuardResult {
  let query = input.query.replace(/\s+/gu, ' ').trim();
  query = query.replace(KEY_LIKE, ' ').replace(/\s+/gu, ' ').trim();
  if (!query) return { ok: false, reason: 'EMPTY' };
  if (Array.from(query).length > MAX_QUERY_CHARS) return { ok: false, reason: 'TOO_LONG' };

  const privateJoined = input.privateTexts.join('\n').toLowerCase();
  if (privateJoined) {
    const owner = input.ownerText.toLowerCase();
    // Identifiers that appear in private text and were not typed by the owner are removed.
    query = query
      .replace(IDENTIFIER, (token) =>
        token.length >= 6 &&
        privateJoined.includes(token.toLowerCase()) &&
        !owner.includes(token.toLowerCase())
          ? ' '
          : token,
      )
      .replace(/\s+/gu, ' ')
      .trim();
    if (!query) return { ok: false, reason: 'PRIVATE_TEXT' };
    // Copied passages: any 4-word sequence of the query found in private text (and not in the question).
    const privateShingles = shingles(words(privateJoined), SHINGLE_WORDS);
    const ownerShingles = shingles(words(owner), SHINGLE_WORDS);
    for (const s of shingles(words(query), SHINGLE_WORDS)) {
      if (privateShingles.has(s) && !ownerShingles.has(s)) return { ok: false, reason: 'PRIVATE_TEXT' };
    }
  }
  return { ok: true, query };
}
