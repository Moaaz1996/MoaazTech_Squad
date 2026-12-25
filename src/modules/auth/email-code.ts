import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';

import type { Locale } from '@/lib/i18n/config';

/**
 * CR-017 e-mailed one-time codes (RULE-090, RULE-094; ADR-004 amendment CR-017 §2, §6d; data-model.md §2.10).
 *
 * The code is made from a cryptographic random source, kept only in memory for the one call that hands it to the
 * mail adapter, and stored as an HMAC-SHA-256 keyed with a server key (derived from the existing key encryption
 * key, never stored in the database). Nothing here logs, returns or persists the code itself.
 */

export type EmailCodePurpose =
  | 'sign_in'
  | 'reauthenticate'
  | 'change_password'
  | 'password_reset'
  | 'sign_up'
  | 'staff_setup'
  | 'staff_reset';

/** RULE-090: valid 10 minutes. */
export const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
/** RULE-090: "Send a new code" after 60 seconds (per person and purpose). */
export const EMAIL_CODE_RESEND_MS = 60 * 1000;
/** RULE-090: at most 5 codes per account in any 60 minutes (all purposes). */
export const EMAIL_CODE_HOURLY_MAX = 5;
export const EMAIL_CODE_WINDOW_MS = 60 * 60 * 1000;
/** RULE-090: 5 wrong entries end a code. */
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
/** RULE-090 / Q-5: the sign-in step stays open 10 minutes after the last code, at most 30 minutes after the password. */
export const SIGN_IN_STEP_MS = 10 * 60 * 1000;
export const SIGN_IN_MAX_MS = 30 * 60 * 1000;

/** Six random digits (leading zeros kept). */
export function newEmailCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Hex HMAC-SHA-256 of the code, bound to its purpose (a sign-in code never matches a re-authentication code). */
export function hashEmailCode(key: Buffer, purpose: EmailCodePurpose, code: string): string {
  return createHmac('sha256', key).update(`msq-email-code-v1:${purpose}:${code}`).digest('hex');
}

/** Constant-time comparison of two hex hashes of the same length. */
export function sameCodeHash(expectedHex: string, actualHex: string): boolean {
  const a = Buffer.from(expectedHex, 'hex');
  const b = Buffer.from(actualHex, 'hex');
  return a.length === 32 && a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Masked address for responses and screens (`m***@e***.com`): the first character of the local part and of the
 * domain name, and the top-level domain. Never the full address (RULE-094: responses carry only masked data).
 */
export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.trim().split('@');
  const dot = domain.lastIndexOf('.');
  const name = dot > 0 ? domain.slice(0, dot) : domain;
  const tld = dot > 0 ? domain.slice(dot) : '';
  return `${local.slice(0, 1)}***@${name.slice(0, 1)}***${tld}`;
}

/** What the mail adapter needs to send one code. The only object that ever holds the code outside the issuer. */
export interface SecurityCodeMail {
  to: string;
  language: Locale;
  timeZone: string;
  purpose: EmailCodePurpose;
  code: string;
  expiresAt: Date;
  /** The code row id: a retried call never sends twice. */
  idempotencyKey: string;
}

/** CR-020 C2 (EC-170): no code, no link and no name; the same rules as a code mail for logs and errors. */
export interface SignUpNoticeMail {
  to: string;
  language: Locale;
  idempotencyKey: string;
}

/**
 * CR-020 C2b: a short service mail that is not a notification of an open account: an invitation, "you no longer have
 * access", a security alert of a login without an account. Names given by people are plain text, never a link (SEC-074).
 */
export interface ServiceMail {
  to: string;
  language: Locale;
  subject: string;
  paragraphs: string[];
  link?: { label: string; url: string };
  footer: string;
  idempotencyKey: string;
}

export type SecurityCodeMailResult = { ok: true; providerId?: string } | { ok: false };

/**
 * Port to the e-mail provider for security codes (ADR-011 amendment CR-017 §1): sent at once, 10-second time-out,
 * no automatic retry. Implementations never log or report the message body; a provider error is reduced to
 * `{ ok: false }`.
 */
export interface SecurityCodeMailer {
  sendSecurityCode(mail: SecurityCodeMail): Promise<SecurityCodeMailResult>;
  /** CR-020 C2 (EC-170): "someone tried to sign up with your address", to an address that already has a login. */
  sendSignUpNotice(mail: SignUpNoticeMail): Promise<SecurityCodeMailResult>;
  sendServiceMail(mail: ServiceMail): Promise<SecurityCodeMailResult>;
}
