import * as crypto from 'node:crypto';
import { promisify } from 'node:util';

import type { Keyring } from '@/lib/crypto/envelope';

import { purposeKey } from '@/lib/crypto/keyed-hash';

/**
 * CR-020 C3 (ADR-042 §2): staff passwords. Argon2id of Node's own crypto (64 MiB, 3 passes, 1 lane, 16-byte salt,
 * 32-byte tag) with a pepper derived from the keyring; scrypt (N = 2^17, r = 8, p = 1) where the runtime has no Argon2.
 * The stored text names its algorithm and parameters, so an old hash is recognised and replaced after a good sign-in.
 */
const SALT_BYTES = 16;
const TAG_BYTES = 32;
const ARGON2 = { memory: 65_536, passes: 3, parallelism: 1 } as const;
const SCRYPT = { ln: 17, r: 8, p: 1 } as const;
const ARGON2_PREFIX = `$argon2id$v=19$m=${ARGON2.memory},t=${ARGON2.passes},p=${ARGON2.parallelism}$`;
const SCRYPT_PREFIX = `$scrypt$ln=${SCRYPT.ln},r=${SCRYPT.r},p=${SCRYPT.p}$`;
/** Limits for a stored hash, so a damaged row cannot ask for unbounded work. */
const MAX_MEMORY_KIB = 262_144;
const MAX_PASSES = 10;

export interface StoredPassword {
  hash: string;
  pepperVersion: number;
}

interface Argon2Cost {
  memory: number;
  passes: number;
  parallelism: number;
}

const argon2Available = typeof crypto.argon2 === 'function';
const scrypt = promisify(crypto.scrypt) as (
  password: Buffer,
  salt: Buffer,
  keylen: number,
  options: crypto.ScryptOptions,
) => Promise<Buffer>;

function argon2id(password: string, salt: Buffer, pepper: Buffer, cost: Argon2Cost): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.argon2(
      'argon2id',
      { message: Buffer.from(password, 'utf8'), nonce: salt, secret: pepper, tagLength: TAG_BYTES, ...cost },
      (error, tag) => (error ? reject(error) : resolve(tag)),
    );
  });
}

function scryptHash(password: string, salt: Buffer, pepper: Buffer): Promise<Buffer> {
  const keyed = crypto.createHmac('sha256', pepper).update(password, 'utf8').digest();
  const N = 2 ** SCRYPT.ln;
  return scrypt(keyed, salt, TAG_BYTES, { N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 256 * N * SCRYPT.r });
}

const encode = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/u, '');

function pepperFor(keyring: Keyring, version: number): Buffer {
  const pepper = purposeKey(keyring, 'staff_password', version);
  if (!pepper) throw new Error('keyring has no key for this password hash');
  return pepper;
}

export async function hashPassword(
  keyring: Keyring,
  password: string,
  algorithm: 'argon2id' | 'scrypt' = argon2Available ? 'argon2id' : 'scrypt',
): Promise<StoredPassword> {
  const pepperVersion = keyring.currentVersion;
  const pepper = pepperFor(keyring, pepperVersion);
  const salt = crypto.randomBytes(SALT_BYTES);
  const tag =
    algorithm === 'argon2id'
      ? await argon2id(password, salt, pepper, ARGON2)
      : await scryptHash(password, salt, pepper);
  const prefix = algorithm === 'argon2id' ? ARGON2_PREFIX : SCRYPT_PREFIX;
  return { hash: `${prefix}${encode(salt)}$${encode(tag)}`, pepperVersion };
}

const ARGON2_FORMAT =
  /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,3}),p=(\d{1,2})\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/u;

export async function verifyPassword(
  keyring: Keyring,
  password: string,
  stored: StoredPassword,
): Promise<boolean> {
  const pepper = pepperFor(keyring, stored.pepperVersion);
  let expected: Buffer;
  let actual: Buffer;
  const match = ARGON2_FORMAT.exec(stored.hash);
  if (match) {
    const cost = { memory: Number(match[1]), passes: Number(match[2]), parallelism: Number(match[3]) };
    if (cost.memory > MAX_MEMORY_KIB || cost.passes > MAX_PASSES || cost.parallelism > 4) return false;
    expected = Buffer.from(match[5] as string, 'base64');
    actual = await argon2id(password, Buffer.from(match[4] as string, 'base64'), pepper, cost);
  } else if (stored.hash.startsWith(SCRYPT_PREFIX)) {
    const [salt = '', tag = ''] = stored.hash.slice(SCRYPT_PREFIX.length).split('$');
    expected = Buffer.from(tag, 'base64');
    actual = await scryptHash(password, Buffer.from(salt, 'base64'), pepper);
  } else {
    return false;
  }
  return expected.byteLength === TAG_BYTES && crypto.timingSafeEqual(expected, actual);
}

/** Older parameters, the scrypt fallback on a runtime that has Argon2 now, or an older keyring version. */
export function needsRehash(keyring: Keyring, stored: StoredPassword): boolean {
  return (
    stored.pepperVersion !== keyring.currentVersion ||
    !stored.hash.startsWith(argon2Available ? ARGON2_PREFIX : SCRYPT_PREFIX)
  );
}
