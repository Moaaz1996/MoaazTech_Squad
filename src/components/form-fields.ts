import type { CSSProperties } from 'react';

/**
 * DEF-018: browsers and password managers must fill the owner's e-mail and password only where credentials are
 * really typed (sign-in, TOTP / recovery code, re-authentication). Every other field spreads one of the prop sets
 * below; `src/components/form-fields.test.ts` fails when a field in `src/` has neither these props nor a
 * credential `autoComplete` from {@link CREDENTIAL_AUTOCOMPLETE}.
 *
 * Why these attributes:
 * - `autoComplete="off"`: the standard "do not fill or remember" hint. Browsers honour it for ordinary fields
 *   (MDN, "Turning off form autocompletion") but not for username/password pairs, so a non-credential field must
 *   also never look like one (no `type="password"`, no name/id with "email", "user", "login" or "pass").
 * - `data-1p-ignore`, `data-lpignore`, `data-bwignore`, `data-form-type="other"`: the opt-out hints read by
 *   1Password, LastPass, Bitwarden and Dashlane, which do not always follow `autocomplete`.
 */
const PASSWORD_MANAGER_IGNORE = {
  'data-1p-ignore': 'true',
  'data-lpignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const;

/** Spread on every `<input>`, `<textarea>` and `<select>` that is not a credential field. */
export const nonCredentialInputProps = { autoComplete: 'off', ...PASSWORD_MANAGER_IGNORE } as const;

/** Spread on every `<form>` that holds no credential field. */
export const nonCredentialFormProps = { autoComplete: 'off', ...PASSWORD_MANAGER_IGNORE } as const;

/**
 * Secrets the owner pastes in (AI provider API keys). A `type="password"` field is a login field to every
 * browser: Chrome, Edge and Safari ignore `autocomplete="off"` there, fill the saved sign-in password into it,
 * treat the text field before it as the username (the staging defect) and offer to save the key as a password.
 * `new-password` stops the fill in most browsers but still makes them suggest a generated password and save the
 * key. So the field is `type="text"` (never treated as a credential, `autocomplete="off"` keeps it out of form
 * history) and the characters are masked with `-webkit-text-security`, supported by Chrome/Edge, Safari and
 * Firefox 114+ (MDN browser-compat-data). The field is never given a value by the app.
 */
export const secretInputProps = {
  ...nonCredentialInputProps,
  type: 'text',
  autoCapitalize: 'off',
  autoCorrect: 'off',
  spellCheck: false,
  style: { WebkitTextSecurity: 'disc' } as unknown as CSSProperties,
} as const;

/** The only `autoComplete` values allowed in `src/`, and only on the credential fields listed in the test. */
export const CREDENTIAL_AUTOCOMPLETE = [
  'username',
  'current-password',
  'new-password', // CR-017 B3: change password and forgot password (the browser may offer a strong password)
  'one-time-code',
] as const;
