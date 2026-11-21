import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

/**
 * Envelope encryption (ADR-014): every secret gets a fresh 256-bit data key (DEK); the secret is encrypted
 * with AES-256-GCM under the DEK, and the DEK is wrapped (AES-256-GCM) with the key-encryption key (KEK,
 * `APP_KEK`). The database only ever sees ciphertext. Associated data binds a ciphertext to its owner
 * (e.g. the account id) so it cannot be moved to another row.
 */
const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;
const WRAPPED_DEK_BYTES = IV_BYTES + KEY_BYTES + TAG_BYTES;
const BLOB_FORMAT = 1;

export interface Keyring {
  currentVersion: number;
  keyFor(version: number): Buffer | undefined;
}

export interface Sealed {
  ciphertext: Buffer; // AES-GCM output followed by the 16-byte tag
  iv: Buffer;
  wrappedDek: Buffer; // iv || encrypted DEK || tag
  kekVersion: number;
}

export class DecryptionError extends Error {
  constructor() {
    super('DECRYPTION_FAILED');
    this.name = 'DecryptionError';
  }
}

/** Builds a keyring from the base64 KEK and its version. Old versions can be added for rotation later. */
export function createKeyring(
  kekBase64: string,
  version: number,
  previous: Record<number, string> = {},
): Keyring {
  const keys = new Map<number, Buffer>();
  for (const [v, k] of Object.entries(previous)) keys.set(Number(v), decodeKey(k));
  keys.set(version, decodeKey(kekBase64));
  return { currentVersion: version, keyFor: (v) => keys.get(v) };
}

function decodeKey(base64: string): Buffer {
  const key = Buffer.from(base64, 'base64');
  if (key.byteLength !== KEY_BYTES) throw new Error('KEK must be 32 bytes (base64)');
  return key;
}

function encrypt(key: Buffer, plaintext: Buffer, aad: string): { iv: Buffer; data: Buffer } {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(ALGO, key, iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const data = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  return { iv, data };
}

function decrypt(key: Buffer, iv: Buffer, data: Buffer, aad: string): Buffer {
  if (iv.byteLength !== IV_BYTES || data.byteLength < TAG_BYTES) throw new DecryptionError();
  try {
    const decipher = createDecipheriv(ALGO, key, iv);
    decipher.setAAD(Buffer.from(aad, 'utf8'));
    decipher.setAuthTag(data.subarray(data.byteLength - TAG_BYTES));
    return Buffer.concat([decipher.update(data.subarray(0, data.byteLength - TAG_BYTES)), decipher.final()]);
  } catch {
    throw new DecryptionError();
  }
}

export function seal(keyring: Keyring, plaintext: string | Buffer, aad: string): Sealed {
  const kek = keyring.keyFor(keyring.currentVersion);
  if (!kek) throw new Error('current KEK missing');
  const dek = randomBytes(KEY_BYTES);
  try {
    const body = encrypt(dek, Buffer.isBuffer(plaintext) ? plaintext : Buffer.from(plaintext, 'utf8'), aad);
    const wrapped = encrypt(kek, dek, `dek:v${keyring.currentVersion}`);
    return {
      ciphertext: body.data,
      iv: body.iv,
      wrappedDek: Buffer.concat([wrapped.iv, wrapped.data]),
      kekVersion: keyring.currentVersion,
    };
  } finally {
    dek.fill(0);
  }
}

export function open(keyring: Keyring, sealed: Sealed, aad: string): Buffer {
  const kek = keyring.keyFor(sealed.kekVersion);
  if (!kek || sealed.wrappedDek.byteLength !== WRAPPED_DEK_BYTES) throw new DecryptionError();
  const dek = decrypt(
    kek,
    sealed.wrappedDek.subarray(0, IV_BYTES),
    sealed.wrappedDek.subarray(IV_BYTES),
    `dek:v${sealed.kekVersion}`,
  );
  try {
    return decrypt(dek, sealed.iv, sealed.ciphertext, aad);
  } finally {
    dek.fill(0);
  }
}

/** Self-contained binary form for single `bytea` columns: format | kekVersion | wrappedDek | iv | ciphertext. */
export function sealToBlob(keyring: Keyring, plaintext: string | Buffer, aad: string): Buffer {
  const s = seal(keyring, plaintext, aad);
  const header = Buffer.alloc(3);
  header.writeUInt8(BLOB_FORMAT, 0);
  header.writeUInt16BE(s.kekVersion, 1);
  return Buffer.concat([header, s.wrappedDek, s.iv, s.ciphertext]);
}

export function openBlob(keyring: Keyring, blob: Buffer, aad: string): Buffer {
  if (blob.byteLength < 3 + WRAPPED_DEK_BYTES + IV_BYTES + TAG_BYTES || blob.readUInt8(0) !== BLOB_FORMAT) {
    throw new DecryptionError();
  }
  const kekVersion = blob.readUInt16BE(1);
  let offset = 3;
  const wrappedDek = blob.subarray(offset, (offset += WRAPPED_DEK_BYTES));
  const iv = blob.subarray(offset, (offset += IV_BYTES));
  return open(keyring, { kekVersion, wrappedDek, iv, ciphertext: blob.subarray(offset) }, aad);
}
