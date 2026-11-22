import { randomInt } from 'node:crypto';

import { slowHash, verifySlowHash } from '@/lib/crypto/hash';

/** 10 single-use recovery codes, format XXXX-XXXX (openapi MfaVerifyRequest), stored only as scrypt hashes. */
export const RECOVERY_CODE_COUNT = 10;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I to avoid misreading
export const RECOVERY_CODE_PATTERN = /^[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function generateRecoveryCode(): string {
  const chars = Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4).join('')}`;
}

export async function generateRecoveryCodes(): Promise<{ codes: string[]; hashes: string[] }> {
  const codes = Array.from({ length: RECOVERY_CODE_COUNT }, generateRecoveryCode);
  return { codes, hashes: await Promise.all(codes.map((c) => slowHash(c))) };
}

/** Returns the id of the matching unused code, if any. */
export async function matchRecoveryCode(
  code: string,
  stored: { id: string; code_hash: string }[],
): Promise<string | undefined> {
  for (const row of stored) {
    if (await verifySlowHash(code, row.code_hash)) return row.id;
  }
  return undefined;
}
