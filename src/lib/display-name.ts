/**
 * CR-012 owner's display name rules, shared by the API (auth module) and the Settings form (FR-102, RULE-081, EC-086; api-documentation.md API-113; data-model.md §2.8).
 * Normalised to Unicode NFC with every Unicode space removed at both ends; empty means "no name" (null, the app
 * shows the e-mail). 1–60 characters counted as Unicode code points, like Postgres `char_length` in the
 * database check. Control characters (line breaks included) and the text-direction override and isolate
 * characters U+202A–U+202E and U+2066–U+2069 are refused, so a name can never turn the text around it.
 */
export const DISPLAY_NAME_MAX = 60;
/** Raw input bound before normalising (UpdateMeRequest.displayName maxLength). */
export const DISPLAY_NAME_RAW_MAX = 200;

const EDGE_SPACES = /^[\s\u200b\u180e]+|[\s\u200b\u180e]+$/gu;
const CONTROL = /[\p{Cc}\u2028\u2029]/u;
const BIDI_CONTROL = /[\u202a-\u202e\u2066-\u2069]/u;

/** NFC and trimmed; null when nothing is left. Does not check the limits. */
export function normaliseDisplayName(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  const name = raw.normalize('NFC').replace(EDGE_SPACES, '');
  return name.length === 0 ? null : name;
}

export type DisplayNameProblem = 'tooLong' | 'invalidCharacters';

/** Why a normalised name cannot be stored, or null when it can. */
export function displayNameProblem(name: string): DisplayNameProblem | null {
  if (Array.from(name).length > DISPLAY_NAME_MAX) return 'tooLong';
  if (CONTROL.test(name) || BIDI_CONTROL.test(name)) return 'invalidCharacters';
  return null;
}
