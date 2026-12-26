import * as crypto from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { createKeyring } from '@/lib/crypto/envelope';

import { BACKUP_CODE_COUNT, newBackupCodes, normaliseBackupCode } from '@/lib/backup-codes';
import { keyedHash, keyedHashes } from '@/lib/crypto/keyed-hash';
import { hashPassword, needsRehash, verifyPassword } from './password-hash';
import { base32, matchingStep, newTotpSecret, otpauthUri, stepOf, totpAtStep } from './totp';

const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const PASSWORD = ['Correct', '-', 'Horse', '7'].join('');

describe('CR-020 C3 ADR-042 §3 authenticator codes (RFC 6238)', () => {
  const secret = Buffer.from('12345678901234567890', 'ascii');

  it('US-128 gives the values of RFC 6238 appendix B (SHA-1, 8 digits)', () => {
    const vectors: [number, string][] = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
      [20000000000, '65353130'],
    ];
    for (const [seconds, code] of vectors)
      expect(totpAtStep(secret, stepOf(new Date(seconds * 1000)), 8), String(seconds)).toBe(code);
  });

  it('US-128 accepts one step either side and names the step, nothing further away or misshaped', () => {
    const now = new Date(1111111111 * 1000);
    const step = stepOf(now);
    for (const offset of [-1, 0, 1])
      expect(matchingStep(secret, totpAtStep(secret, step + offset), now)).toBe(step + offset);
    for (const offset of [-2, 2])
      expect(matchingStep(secret, totpAtStep(secret, step + offset), now)).toBeNull();
    for (const code of ['', '12345', '1234567', 'abcdef', '１２３４５６'])
      expect(matchingStep(secret, code, now)).toBeNull();
  });

  it('US-130 the QR address names the admin portal, so the entry is not mistaken for the customer one', () => {
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
    const uri = new URL(otpauthUri('MoaazTech Squad Admin', 'a+b@example.test', newTotpSecret()));
    expect(uri.protocol).toBe('otpauth:');
    expect(decodeURIComponent(uri.pathname)).toContain('MoaazTech Squad Admin:a+b@example.test');
    expect(uri.searchParams.get('issuer')).toBe('MoaazTech Squad Admin');
    expect(uri.searchParams.get('secret')).toMatch(/^[A-Z2-7]{32}$/u);
    expect(uri.search).not.toContain('+');
  });
});

describe('CR-020 C3 ADR-042 §2 staff passwords', () => {
  it('SEC-086 the runtime has Argon2id and gives the test vector of RFC 9106 §5.3', () => {
    const tag = crypto.argon2Sync('argon2id', {
      message: Buffer.alloc(32, 1),
      nonce: Buffer.alloc(16, 2),
      secret: Buffer.alloc(8, 3),
      associatedData: Buffer.alloc(12, 4),
      memory: 32,
      passes: 3,
      parallelism: 4,
      tagLength: 32,
    });
    expect(tag.toString('hex')).toBe('0d640df58d78766c08c037a34a8b53c9d01ef0452d75b65eb52520e96b01e659');
  });

  it('SEC-086 the hash is salted, names its parameters and needs the pepper of the keyring', async () => {
    const [a, b] = await Promise.all([hashPassword(keyring, PASSWORD), hashPassword(keyring, PASSWORD)]);
    expect(a.hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/u);
    expect(a.hash).not.toBe(b.hash);
    expect(await verifyPassword(keyring, PASSWORD, a)).toBe(true);
    expect(await verifyPassword(keyring, `${PASSWORD} `, a)).toBe(false);
    const other = createKeyring(Buffer.alloc(32, 8).toString('base64'), 1);
    expect(await verifyPassword(other, PASSWORD, a)).toBe(false);
    expect(needsRehash(keyring, a)).toBe(false);
  });

  it('SEC-086 a scrypt hash (runtime without Argon2) still works and is replaced; a damaged one is refused', async () => {
    const old = await hashPassword(keyring, PASSWORD, 'scrypt');
    expect(old.hash).toMatch(/^\$scrypt\$ln=17,r=8,p=1\$/u);
    expect(await verifyPassword(keyring, PASSWORD, old)).toBe(true);
    expect(await verifyPassword(keyring, 'wrong', old)).toBe(false);
    expect(needsRehash(keyring, old)).toBe(true);
    for (const hash of ['', 'plain', '$scrypt$ln=17,r=8,p=1$', '$argon2id$v=19$m=9999999,t=3,p=1$AAAA$AAAA'])
      expect(await verifyPassword(keyring, PASSWORD, { hash, pepperVersion: 1 }), hash).toBe(false);
  });

  it('SEC-086 one key per purpose: the same text never gives the same hash for two purposes', () => {
    const purposes = [
      'staff_password',
      'staff_backup_code',
      'staff_lockout',
      'staff_setup_code',
      'staff_new_password',
      'staff_reset_code',
    ] as const;
    expect(new Set(purposes.map((p) => keyedHash(keyring, p, 'x'))).size).toBe(purposes.length);
    expect(keyedHashes(keyring, 'staff_backup_code', 'x')).toEqual([
      keyedHash(keyring, 'staff_backup_code', 'x'),
    ]);
  });
});

describe('CR-020 C3 RULE-136 staff backup codes', () => {
  it('US-133 makes 10 different codes without look-alike letters', () => {
    const codes = newBackupCodes();
    expect(new Set(codes).size).toBe(BACKUP_CODE_COUNT);
    for (const code of codes) expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/u);
  });

  it('US-133 TC-487 reads a code as people type it, and nothing else', () => {
    for (const typed of ['7K3QF-9XZ2M', ' 7k3qf 9xz2m ', '7k3qf9xz2m'])
      expect(normaliseBackupCode(typed)).toBe('7K3QF9XZ2M');
    expect(normaliseBackupCode('OIL00-00000')).toBe('0110000000');
    for (const typed of ['', '123456', '7K3QF-9XZ2', '7K3QF-9XZ2MM', '7K3QF-9XZ2U'])
      expect(normaliseBackupCode(typed)).toBeNull();
  });
});
