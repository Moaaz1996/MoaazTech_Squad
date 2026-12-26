import { randomBytes } from 'node:crypto';

/** CR-020 C3 (RULE-136): 10 one-time codes `XXXXX-XXXXX` in Crockford base-32 (no I, L, O, U): 50 random bits each. */
export const BACKUP_CODE_COUNT = 10;
/** An app or e-mailed code of 6 digits, or a backup code as typed (openapi `MfaVerifyRequest.code`). */
export const CODE_OR_BACKUP_CODE = /^([0-9]{6}|[0-9A-Za-z]{5}-?[0-9A-Za-z]{5})$/;
/** "Only a few left": the portal suggests a new set. */
export const BACKUP_CODE_LOW = 2;
/** A new set, returned once; only keyed hashes are stored. */
export interface BackupCodeSet {
  codes: string[];
  createdAt: string;
}

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LENGTH = 10;

function newCode(): string {
  // The low 5 bits of a random byte pick one of the 32 characters, so every character is equally likely.
  const chars = [...randomBytes(LENGTH)].map((byte) => ALPHABET[byte & 31]).join('');
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

export function newBackupCodes(): string[] {
  const codes = new Set<string>();
  while (codes.size < BACKUP_CODE_COUNT) codes.add(newCode());
  return [...codes];
}

/** As typed: any case, with or without the dash, O for 0 and I or L for 1. Null when it cannot be a backup code. */
export function normaliseBackupCode(typed: string): string | null {
  const code = typed.trim().toUpperCase().replace(/[\s-]/gu, '').replaceAll('O', '0').replace(/[IL]/gu, '1');
  return code.length === LENGTH && [...code].every((ch) => ALPHABET.includes(ch)) ? code : null;
}
