import { createHmac, hkdfSync } from 'node:crypto';

import type { Keyring } from './envelope';

/**
 * CR-020 C3 (ADR-004 rev 3c §3, ADR-042 §2, §3): one key per purpose, derived from the existing keyring with HKDF-SHA-256. No new secret,
 * and a value made for one purpose never matches another one (a customer backup code is not a staff backup code).
 */
export type KeyPurpose =
  | 'mfa_backup_code'
  | 'mail_recipient'
  | 'staff_password'
  | 'staff_backup_code'
  | 'staff_lockout'
  | 'staff_setup_code'
  | 'staff_new_password'
  | 'staff_reset_code';

export function purposeKey(keyring: Keyring, purpose: KeyPurpose, version: number): Buffer | undefined {
  const kek = keyring.keyFor(version);
  if (!kek) return undefined;
  return Buffer.from(hkdfSync('sha256', kek, Buffer.alloc(0), `msq:${purpose}:v1`, 32));
}

function currentKey(keyring: Keyring, purpose: KeyPurpose): Buffer {
  const key = purposeKey(keyring, purpose, keyring.currentVersion);
  if (!key) throw new Error('keyring has no current key');
  return key;
}

/** Hex HMAC-SHA-256 with the current key of the purpose. */
export function keyedHash(keyring: Keyring, purpose: KeyPurpose, value: string): string {
  return createHmac('sha256', currentKey(keyring, purpose)).update(value, 'utf8').digest('hex');
}

/** The hash under every key version still in the keyring, so stored hashes survive a key rotation. */
export function keyedHashes(keyring: Keyring, purpose: KeyPurpose, value: string): string[] {
  const out: string[] = [];
  for (let version = keyring.currentVersion; version > 0; version--) {
    const key = purposeKey(keyring, purpose, version);
    if (key) out.push(createHmac('sha256', key).update(value, 'utf8').digest('hex'));
  }
  return out;
}
