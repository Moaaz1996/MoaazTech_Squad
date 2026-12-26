/**
 * One-time code fields (US-001 sign-in step 2, authenticator set-up, re-authentication; ADR-004, CR-017).
 *
 * DEF-023 (phase 08 staging): Chrome/Edge showed part of the saved sign-in password in "Verification code". The
 * sign-in step 2 form was rendered by React in the same place as the step 1 form, without a `key`, and the code
 * `<input>` was at the same child position as the password `<input>`: React kept the same DOM element (it only
 * changed `type`, `id`, `name` and `autocomplete`), so the uncontrolled field kept the password the browser had
 * filled. Fix: each step is its own keyed form (fresh DOM), and every code field is a controlled text field with
 * `autocomplete="one-time-code"` (MDN, "SMS OTP": `type="text"`, `inputmode="numeric"`, a 6-digit pattern), a
 * name and id that do not look like a credential, and the password-manager ignore hints (1Password, LastPass,
 * Bitwarden, Dashlane). The hints do not affect the operating system's one-time-code suggestion.
 *
 * ENH-002 (owner request 2026-12-01): a code field submits its form by itself once it holds exactly six digits.
 */

/** Spread on every one-time code `<input>` (see {@link OneTimeCodeInput}). */
export const OTP_FIELD_ATTRIBUTES = {
  type: 'text',
  autoComplete: 'one-time-code',
  autoCapitalize: 'off',
  autoCorrect: 'off',
  spellCheck: false,
  'data-1p-ignore': 'true',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

const ARABIC_INDIC = /[٠-٩۰-۹]/g;

/** Western digits for Arabic-Indic (٠-٩) and Persian (۰-۹) digits. */
function westernDigits(raw: string): string {
  return raw.replace(ARABIC_INDIC, (d) => String(((d.charCodeAt(0) - 0x0660) % 0x90) % 10));
}

/**
 * What the field shows while the owner types or pastes: Western digits only. CR-017: every code is six digits (an
 * e-mailed code or an authenticator app code); recovery codes are no longer used (Q-7).
 */
export function normaliseCodeInput(raw: string): string {
  return westernDigits(raw).replace(/\D+/g, '');
}

export function isSixDigitCode(value: string): boolean {
  return /^[0-9]{6}$/.test(value);
}

/** The code sent to API-003/007/119: six digits (openapi MfaVerifyRequest, ReauthRequest). */
export function toSubmittedCode(raw: string): string {
  return normaliseCodeInput(raw);
}

/** Where the code came from (CR-017 RULE-089): an e-mailed code, the authenticator app or a backup code (RULE-136). */
export type CodeMethod = 'email' | 'totp' | 'backup_code';

export function isCodeMethod(value: unknown): value is CodeMethod {
  return value === 'email' || value === 'totp' || value === 'backup_code';
}

/** The code of a form that holds a `OneTimeCodeInput`, or for a backup code a `BackupCodeInput`. */
export function codeOf(form: FormData, method: CodeMethod): string {
  if (method !== 'backup_code') return toSubmittedCode(String(form.get('otp') ?? ''));
  return String(form.get('backupCode') ?? '')
    .trim()
    .replace(/\s+/gu, '-');
}

/**
 * API-007 body from a re-authentication form (CR-017 RULE-089: always the password **and** a code, never the
 * password alone). `null` while the owner has not chosen where the code comes from yet (the form has no `method`).
 */
export function reauthBody(form: FormData): { password: string; method: CodeMethod; code: string } | null {
  const method = form.get('method');
  if (!isCodeMethod(method)) return null;
  return {
    password: String(form.get('password') ?? ''),
    method,
    code: codeOf(form, method),
  };
}

/**
 * ENH-002: decides when a code field may submit its form by itself. Only a value of exactly six digits, only
 * while nothing is being submitted, and only once per value: a re-render (or React Strict Mode running an effect
 * twice) never sends the same code again. Editing the value re-arms it. Partial input never submits, so the
 * lockout (5 failures in 15 minutes, RULE-066) only counts codes the owner finished typing.
 */
export class AutoSubmitGuard {
  private last: string | null = null;

  shouldSubmit(value: string, busy: boolean): boolean {
    if (!isSixDigitCode(value)) {
      this.last = null;
      return false;
    }
    if (busy || this.last === value) return false;
    this.last = value;
    return true;
  }
}
