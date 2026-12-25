import type { Locale } from './i18n/config';

/**
 * RULE-125 (ADR-033 §1): the id a user quotes to support, `XXXX-XXXX` in Crockford base 32 (no I, L, O or U). It comes from
 * the id of the request, the job or the message, so the server and the browser get the same one without asking.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 8;

function format(value: bigint): string {
  let rest = value;
  let text = '';
  for (let i = 0; i < LENGTH; i += 1) {
    text = ALPHABET.charAt(Number(rest & 31n)) + text;
    rest >>= 5n;
  }
  return `${text.slice(0, 4)}-${text.slice(4)}`;
}

/** The first 40 bits of a random UUID. */
export function errorReference(uuid: string): string {
  const digits = uuid.replace(/[^0-9a-f]/gi, '').slice(0, 10);
  return format(BigInt(`0x${digits || '0'}`));
}

/** A page that could not be shown: Next.js gives the browser and the server the same digest, a number of 32 bits. */
export function digestReference(digest: string | undefined): string | null {
  const number = /^\d{1,12}/.exec(digest ?? '')?.[0];
  return number ? format(BigInt(number)) : null;
}

/** What a user typed: small letters, no hyphen, and the letters that look like a digit. */
export function parseReference(text: string): string | null {
  const plain = text.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{8}$/.test(plain) ? `${plain.slice(0, 4)}-${plain.slice(4)}` : null;
}

const LABEL: Record<Locale, string> = { ar: 'الرقم المرجعي', en: 'reference' };

/** The message with its reference; the id keeps its own direction inside an Arabic sentence. */
export function withReference(message: string, reference: string, locale: Locale): string {
  return `${message} (${LABEL[locale]} \u2066${reference}\u2069)`;
}
