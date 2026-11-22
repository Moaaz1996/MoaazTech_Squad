import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCb) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

/** URL-safe random token (default 256 bits). Store only its SHA-256 hash. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

/** Salted hash for IPs and e-mail addresses in logs and counters (raw values are never stored). */
export function saltedHash(salt: string, kind: 'ip' | 'email', value: string): string {
  return sha256Hex(`${salt}|${kind}|${value}`);
}

/** Slow hash for low-entropy secrets such as recovery codes: `scrypt$<salt>$<hash>`. */
export async function slowHash(secret: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(secret, salt, 32);
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function verifySlowHash(secret: string, stored: string): Promise<boolean> {
  const [scheme, saltPart, hashPart] = stored.split('$');
  if (scheme !== 'scrypt' || !saltPart || !hashPart) return false;
  const expected = Buffer.from(hashPart, 'base64url');
  const actual = await scrypt(secret, Buffer.from(saltPart, 'base64url'), expected.byteLength);
  return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected);
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.byteLength === y.byteLength && timingSafeEqual(x, y);
}
