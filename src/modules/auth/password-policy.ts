import { createHash } from 'node:crypto';

/**
 * CR-017 password policy (RULE-092, RULE-095, RULE-096; owner decision 2026-12-15: minimum 8, maximum 64).
 * Length is counted in Unicode characters after NFC normalisation (P), so an Arabic letter counts once. The
 * password itself is used as typed (never normalised before it reaches the identity provider).
 */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;
/**
 * SEC-032 (CR-017 B3 security review): the identity provider stores bcrypt hashes and refuses a password longer
 * than 72 bytes in UTF-8 (supabase/auth `internal/api/password.go` `MaxPasswordLength`, checked through Context7 on
 * 2026-12-15) with `400 validation_failed`. An Arabic letter is 2 bytes and an emoji 4, so 64 characters can be up
 * to 256 bytes: such a password is refused here as `too_long` before any code is sent, never at the provider.
 */
export const PASSWORD_MAX_BYTES = 72;

/** `Problem.reasons` of PASSWORD_TOO_WEAK (openapi.yaml). Never the password. */
export type PasswordReason = 'too_short' | 'too_long' | 'same_as_current' | 'found_in_breach';

/** Unicode characters after NFC normalisation (P). */
export function passwordLength(password: string): number {
  return [...password.normalize('NFC')].length;
}

/** RULE-096: a password under 8 characters forces a change at the next web sign-in. */
export function isShortPassword(password: string): boolean {
  return passwordLength(password) < PASSWORD_MIN;
}

/**
 * RULE-092: the length rules only (8..64 characters), plus the provider's 72-byte limit of the password as typed
 * (SEC-032; it is sent to the provider as typed, so the bytes are counted before normalisation).
 */
export function lengthReasons(password: string): PasswordReason[] {
  const n = passwordLength(password);
  if (n < PASSWORD_MIN) return ['too_short'];
  if (n > PASSWORD_MAX || Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_BYTES) return ['too_long'];
  return [];
}

/** Same password as typed, or the same after NFC normalisation (two spellings of one Arabic or accented text). */
export function samePassword(a: string, b: string): boolean {
  return a === b || a.normalize('NFC') === b.normalize('NFC');
}

/**
 * Port to a known-leaked-password list (RULE-092 "not a known leaked password"; Q-17: unreachable → accepted with
 * a warning and a log line). Implementations never log or send the password; `unavailable` covers time-outs and
 * errors.
 */
export interface LeakedPasswordCheck {
  check(password: string): Promise<'leaked' | 'not_found' | 'unavailable'>;
}

export interface PwnedPasswordsConfig {
  fetch?: typeof fetch;
  /** Default https://api.pwnedpasswords.com; the e2e build points it at the fake stack. */
  baseUrl?: string;
  timeoutMs?: number;
}

/**
 * The app's own leaked-password check (CR-017 §3.6: Supabase's leaked-password protection is a Pro-plan feature).
 * Pwned Passwords range API with k-anonymity: only the first 5 hex characters of the SHA-1 of the password leave
 * the server (`GET /range/{prefix}`, response lines `SUFFIX:COUNT`); the comparison of the 35-character suffix is
 * done here. `Add-Padding` asks for padded responses (padding lines have a count of 0 and never match).
 */
export class PwnedPasswordsCheck implements LeakedPasswordCheck {
  private readonly doFetch: typeof fetch;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;

  constructor(config: PwnedPasswordsConfig = {}) {
    this.doFetch = config.fetch ?? fetch;
    this.baseUrl = (config.baseUrl ?? 'https://api.pwnedpasswords.com').replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs ?? 3_000;
  }

  async check(password: string): Promise<'leaked' | 'not_found' | 'unavailable'> {
    const digest = createHash('sha1').update(password, 'utf8').digest('hex').toUpperCase();
    const prefix = digest.slice(0, 5);
    const suffix = digest.slice(5);
    try {
      const res = await this.doFetch(`${this.baseUrl}/range/${prefix}`, {
        headers: { 'Add-Padding': 'true', 'User-Agent': 'MoaazTech-Squad' },
        signal: AbortSignal.timeout(this.timeoutMs),
        cache: 'no-store',
      });
      if (!res.ok) return 'unavailable';
      const body = await res.text();
      for (const line of body.split(/\r?\n/)) {
        const [hash, count] = line.trim().split(':');
        if (hash?.toUpperCase() === suffix && Number(count) > 0) return 'leaked';
      }
      return 'not_found';
    } catch {
      return 'unavailable';
    }
  }
}
