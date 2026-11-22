import type { Db } from '../db/types';
import { one, toBuffer } from '../db/types';
import { open, seal, type Keyring } from './envelope';

/**
 * Secret store over `secure.secret` (ADR-014, RULE-050). Only the `ai` and `channels` modules may call
 * {@link revealSecret}; plaintext is used in memory per call and never returned by any API.
 */
function aad(accountId: string): string {
  return `secret:${accountId}`;
}

export async function storeSecret(
  db: Db,
  keyring: Keyring,
  accountId: string,
  plaintext: string,
): Promise<string> {
  const s = seal(keyring, plaintext, aad(accountId));
  const rows = await db.query<{ id: string }>(
    `insert into secure.secret (account_id, ciphertext, iv, wrapped_dek, kek_version) values ($1, $2, $3, $4, $5) returning id`,
    [accountId, s.ciphertext, s.iv, s.wrappedDek, s.kekVersion],
  );
  return one(rows).id;
}

export async function revealSecret(
  db: Db,
  keyring: Keyring,
  accountId: string,
  secretId: string,
): Promise<string> {
  const [row] = await db.query<{
    ciphertext: unknown;
    iv: unknown;
    wrapped_dek: unknown;
    kek_version: number;
  }>(`select ciphertext, iv, wrapped_dek, kek_version from secure.secret where id = $1 and account_id = $2`, [
    secretId,
    accountId,
  ]);
  if (!row) throw new Error('SECRET_NOT_FOUND');
  return open(
    keyring,
    {
      ciphertext: toBuffer(row.ciphertext),
      iv: toBuffer(row.iv),
      wrappedDek: toBuffer(row.wrapped_dek),
      kekVersion: Number(row.kek_version),
    },
    aad(accountId),
  ).toString('utf8');
}

export async function deleteSecret(db: Db, accountId: string, secretId: string): Promise<void> {
  await db.query(`delete from secure.secret where id = $1 and account_id = $2`, [secretId, accountId]);
}
