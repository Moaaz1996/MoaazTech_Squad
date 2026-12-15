/**
 * One-time code fields (US-001 sign-in step 2, TOTP enrolment, re-authentication; ADR-004).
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
 * ENH-002 (owner request 2026-12-01): a TOTP field submits its form by itself once it holds exactly six digits.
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

/**
 * `totp`: authenticator code only (enrolment, re-authentication).
 * `any`: sign-in step 2, a TOTP code or a recovery code (XXXX-XXXX) in one field.
 * `recovery`: sign-in step 2 after "Use a recovery code": letters and digits, never auto-submitted.
 */
export type CodeMode = 'totp' | 'any' | 'recovery';

const ARABIC_INDIC = /[٠-٩۰-۹]/g;

/** Western digits for Arabic-Indic (٠-٩) and Persian (۰-۹) digits. */
function westernDigits(raw: string): string {
  return raw.replace(ARABIC_INDIC, (d) => String(((d.charCodeAt(0) - 0x0660) % 0x90) % 10));
}

/** What the field shows while the owner types or pastes: no spaces, Western digits, capital letters. */
export function normaliseCodeInput(raw: string, mode: CodeMode): string {
  const value = westernDigits(raw).replace(/\s+/g, '');
  if (mode === 'totp') return value.replace(/\D+/g, '');
  return value.toUpperCase().replace(/[^A-Z0-9-]+/g, '');
}

export function isSixDigitCode(value: string): boolean {
  return /^[0-9]{6}$/.test(value);
}

/** The code sent to API-003/005/007: six digits, or a recovery code as XXXX-XXXX (openapi MfaVerifyRequest). */
export function toSubmittedCode(raw: string): string {
  const value = normaliseCodeInput(raw, 'any');
  const bare = /^([A-Z0-9]{4})([A-Z0-9]{4})$/.exec(value);
  return bare && !isSixDigitCode(value) ? `${bare[1]}-${bare[2]}` : value;
}

/**
 * API-007 body from a re-authentication form: the password, and the code only while the second factor is on
 * (CR-016, RULE-088; the server decides in any case and asks for a missing code with 400).
 */
export function reauthBody(form: FormData, secondFactor: boolean): { password: string; code?: string } {
  const password = String(form.get('password') ?? '');
  return secondFactor ? { password, code: toSubmittedCode(String(form.get('otp') ?? '')) } : { password };
}

/**
 * ENH-002: decides when a code field may submit its form by itself. Only a value of exactly six digits, only
 * while nothing is being submitted, and only once per value: a re-render (or React Strict Mode running an effect
 * twice) never sends the same code again. Editing the value re-arms it. Partial input never submits, so the
 * lockout (5 failures in 15 minutes, RULE-066) only counts codes the owner finished typing.
 */
export class AutoSubmitGuard {
  private last: string | null = null;

  shouldSubmit(value: string, busy: boolean, mode: CodeMode = 'totp'): boolean {
    if (mode === 'recovery' || !isSixDigitCode(value)) {
      this.last = null;
      return false;
    }
    if (busy || this.last === value) return false;
    this.last = value;
    return true;
  }
}
