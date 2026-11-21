import { describe, expect, it } from 'vitest';

import { createKeyring, DecryptionError, open, openBlob, seal, sealToBlob } from './envelope';

const kek1 = Buffer.alloc(32, 1).toString('base64');
const kek2 = Buffer.alloc(32, 2).toString('base64');

describe('envelope encryption (ADR-014, RULE-050)', () => {
  it('round-trips a secret and never stores the plaintext', () => {
    const keyring = createKeyring(kek1, 1);
    const sealed = seal(keyring, 'sk-secret-a9F2', 'secret:acc-1');
    expect(sealed.iv).toHaveLength(12);
    expect(sealed.wrappedDek).toHaveLength(60);
    expect(sealed.kekVersion).toBe(1);
    expect(sealed.ciphertext.toString('utf8')).not.toContain('sk-secret');
    expect(open(keyring, sealed, 'secret:acc-1').toString('utf8')).toBe('sk-secret-a9F2');
  });

  it('uses a fresh data key and IV each time', () => {
    const keyring = createKeyring(kek1, 1);
    const a = seal(keyring, 'same', 'x');
    const b = seal(keyring, 'same', 'x');
    expect(a.ciphertext.equals(b.ciphertext)).toBe(false);
    expect(a.wrappedDek.equals(b.wrappedDek)).toBe(false);
  });

  it('refuses another account (associated data), tampering and an unknown KEK version', () => {
    const keyring = createKeyring(kek1, 1);
    const sealed = seal(keyring, 'value', 'secret:acc-1');
    expect(() => open(keyring, sealed, 'secret:acc-2')).toThrow(DecryptionError);
    const tampered = { ...sealed, ciphertext: Buffer.from(sealed.ciphertext) };
    tampered.ciphertext[0] = tampered.ciphertext[0]! ^ 1;
    expect(() => open(keyring, tampered, 'secret:acc-1')).toThrow(DecryptionError);
    expect(() => open(keyring, { ...sealed, kekVersion: 9 }, 'secret:acc-1')).toThrow(DecryptionError);
    expect(() => open(keyring, { ...sealed, iv: Buffer.alloc(3) }, 'secret:acc-1')).toThrow(DecryptionError);
  });

  it('supports KEK rotation: old versions still open after a new current version', () => {
    const old = createKeyring(kek1, 1);
    const sealed = seal(old, 'value', 'a');
    const rotated = createKeyring(kek2, 2, { 1: kek1 });
    expect(open(rotated, sealed, 'a').toString()).toBe('value');
    expect(seal(rotated, 'v', 'a').kekVersion).toBe(2);
  });

  it('rejects keys that are not 32 bytes', () => {
    expect(() => createKeyring(Buffer.alloc(16).toString('base64'), 1)).toThrow();
  });

  it('blob form round-trips and rejects malformed blobs', () => {
    const keyring = createKeyring(kek1, 3);
    const blob = sealToBlob(keyring, 'provider-token', 'challenge:u1');
    expect(blob.readUInt8(0)).toBe(1);
    expect(blob.readUInt16BE(1)).toBe(3);
    expect(openBlob(keyring, blob, 'challenge:u1').toString()).toBe('provider-token');
    expect(() => openBlob(keyring, blob, 'challenge:u2')).toThrow(DecryptionError);
    expect(() => openBlob(keyring, Buffer.alloc(10), 'x')).toThrow(DecryptionError);
    const wrongFormat = Buffer.from(blob);
    wrongFormat.writeUInt8(7, 0);
    expect(() => openBlob(keyring, wrongFormat, 'challenge:u1')).toThrow(DecryptionError);
  });
});
