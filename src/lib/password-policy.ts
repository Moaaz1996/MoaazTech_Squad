/**
 * CR-018 RULE-097 / RULE-098: the ONE password rule definition, used by the server (API-122, API-124, API-128, the
 * RULE-096 forced-change check at sign-in, `owner:create`) and by the browser forms (the live rules list of
 * change password, forced change and forgot password). It lives in `src/lib` because components may import only
 * `lib` (eslint module boundaries); `src/modules/auth/password-policy.ts` re-exports it next to the server-only
 * leaked-password check. Pure: no Node or browser API, no clock.
 *
 * Owner decisions of 2026-12-16 (CR-018 §7.1 A-1..A-4, Q-1, Q-5): 8 to 20 characters; at least one English capital
 * letter (A-Z, 0x41..0x5A), one English small letter (a-z, 0x61..0x7A), one digit (0-9, 0x30..0x39) and one special
 * character (the 32 printable ASCII symbols 0x21..0x2F, 0x3A..0x40, 0x5B..0x60, 0x7B..0x7E); ONLY those characters
 * (no space, no tab, no Arabic letter or digit, nothing else); new and confirm equal. Nothing is trimmed or
 * normalised; letters are case-sensitive. Never applied to the sign-in password or the current-password field
 * (EC-158): old passwords keep signing in until they are changed.
 */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 20;

/** The 32 printable ASCII symbols (CR-018 Q-1, approved as recommended). */
export const PASSWORD_SPECIAL_CHARACTERS = '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~';

/** Reasons the browser and the server both find (RULE-098), in the documented order. */
export const PASSWORD_RULE_REASONS = [
  'required',
  'too_short',
  'too_long',
  'no_uppercase',
  'no_lowercase',
  'no_digit',
  'no_special',
  'disallowed_character',
  'confirm_mismatch',
] as const;
export type PasswordRuleReason = (typeof PASSWORD_RULE_REASONS)[number];

/** Every `Problem.reasons` value of PASSWORD_TOO_WEAK (openapi.yaml), in order; the last two need the server. */
export const PASSWORD_REASONS = [...PASSWORD_RULE_REASONS, 'same_as_current', 'found_in_breach'] as const;
export type PasswordReason = (typeof PASSWORD_REASONS)[number];

/**
 * The rules list shown under every new-password field (CR-018 §3.5 L1..L6), with the reasons that make each line
 * "not met". `messages/{ar,en}.json` → `passwordRules.<id>` holds the owner's exact texts.
 */
export const PASSWORD_RULES = [
  { id: 'length', reasons: ['too_short', 'too_long'] },
  { id: 'uppercase', reasons: ['no_uppercase'] },
  { id: 'lowercase', reasons: ['no_lowercase'] },
  { id: 'digit', reasons: ['no_digit'] },
  { id: 'special', reasons: ['no_special'] },
  { id: 'allowed', reasons: ['disallowed_character'] },
] as const satisfies readonly { id: string; reasons: readonly PasswordRuleReason[] }[];
export type PasswordRuleId = (typeof PASSWORD_RULES)[number]['id'];

type CharClass = 'upper' | 'lower' | 'digit' | 'special' | 'other';

/** Exact ASCII ranges by code point (never a locale-aware or Unicode class: `٣` and `Ａ` are `other`). */
export function passwordCharClass(ch: string): CharClass {
  const c = ch.codePointAt(0) ?? -1;
  if (c >= 0x41 && c <= 0x5a) return 'upper';
  if (c >= 0x61 && c <= 0x7a) return 'lower';
  if (c >= 0x30 && c <= 0x39) return 'digit';
  if (
    (c >= 0x21 && c <= 0x2f) ||
    (c >= 0x3a && c <= 0x40) ||
    (c >= 0x5b && c <= 0x60) ||
    (c >= 0x7b && c <= 0x7e)
  )
    return 'special';
  return 'other';
}

/** Characters as the owner sees them (code points), so an emoji or `ب` counts once. */
export function passwordLength(password: string): number {
  return [...password].length;
}

/**
 * RULE-097 / RULE-098: every failed rule of a new password, in the documented order. `confirm` is compared only when
 * it is given (API-124 sends no confirm value: its new password is bound to API-122 by a keyed hash). An empty
 * password answers `required` only (plus `confirm_mismatch` when a non-empty confirm value differs).
 */
export function passwordRuleReasons(password: string, confirm?: string): PasswordRuleReason[] {
  const reasons: PasswordRuleReason[] = [];
  if (password.length === 0) {
    reasons.push('required');
  } else {
    const chars = [...password];
    const seen = new Set(chars.map(passwordCharClass));
    if (chars.length < PASSWORD_MIN) reasons.push('too_short');
    if (chars.length > PASSWORD_MAX) reasons.push('too_long');
    if (!seen.has('upper')) reasons.push('no_uppercase');
    if (!seen.has('lower')) reasons.push('no_lowercase');
    if (!seen.has('digit')) reasons.push('no_digit');
    if (!seen.has('special')) reasons.push('no_special');
    if (seen.has('other')) reasons.push('disallowed_character');
  }
  if (confirm !== undefined && confirm !== password) reasons.push('confirm_mismatch');
  return reasons;
}

/** RULE-098: met / not met per line of the rules list (L1..L6), for the live checklist. */
export function passwordRuleStatus(password: string): Record<PasswordRuleId, boolean> {
  const failed = new Set<PasswordRuleReason>(passwordRuleReasons(password));
  const empty = password.length === 0;
  const status = {} as Record<PasswordRuleId, boolean>;
  for (const rule of PASSWORD_RULES) {
    status[rule.id] = !empty && !rule.reasons.some((r) => failed.has(r));
  }
  return status;
}

/** RULE-096 (as amended by CR-018, A-6): an existing password that breaks RULE-097 forces a change. */
export function meetsPasswordRules(password: string): boolean {
  return passwordRuleReasons(password).length === 0;
}

/** RULE-097 "not the current password": exact comparison (case-sensitive, no normalisation; EC-161). */
export function samePassword(a: string, b: string): boolean {
  return a === b;
}

/** Sorts reasons into the documented order (server answers, RULE-098). */
export function orderPasswordReasons(reasons: Iterable<PasswordReason>): PasswordReason[] {
  const set = new Set(reasons);
  return PASSWORD_REASONS.filter((r) => set.has(r));
}
