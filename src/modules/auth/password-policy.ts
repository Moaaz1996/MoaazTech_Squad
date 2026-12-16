import { createHash } from 'node:crypto';

export {
  PASSWORD_MAX,
  PASSWORD_MIN,
  PASSWORD_REASONS,
  PASSWORD_RULES,
  PASSWORD_RULE_REASONS,
  PASSWORD_SPECIAL_CHARACTERS,
  meetsPasswordRules,
  orderPasswordReasons,
  passwordCharClass,
  passwordLength,
  passwordRuleReasons,
  passwordRuleStatus,
  samePassword,
  type PasswordReason,
  type PasswordRuleId,
  type PasswordRuleReason,
} from '@/lib/password-policy';

/**
 * CR-018 (RULE-097, RULE-098): the password rules are defined ONCE in `src/lib/password-policy.ts` and shared by the
 * server and the browser forms (components may only import `lib`); this module re-exports them for the auth module
 * and adds the server-only part: the known-leaked-password check. The CR-017 rules (8..64 Unicode characters after
 * NFC, any characters, the 72-byte note of SEC-032) are replaced: at most 20 ASCII characters are at most 20 bytes.
 */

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
