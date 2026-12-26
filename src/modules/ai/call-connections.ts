import { open, type Keyring, type Sealed } from '@/lib/crypto/envelope';
import { revealSecret } from '@/lib/crypto/secrets';
import { toBuffer, type Db } from '@/lib/db/types';

import * as repo from './repo';

/** Bound to its row and to `platform.ai_connection`: a customer's sealed key cannot stand in for it, nor the other way round. */
export const platformKeyFor = (id: string) => `platform_ai:${id}`;

/**
 * CR-028 (ADR-045 §4): a connection an AI call can use. An account has its own ones; only the platform owner's workspace gets
 * the platform's, from a database function that answers nothing to every other account.
 */
export interface CallConnection extends repo.ConnectionRow {
  platformKey?: Sealed;
}

interface PlatformRow {
  id: string;
  role: repo.Role;
  provider: string;
  label: string;
  key_last4: string;
  base_url: string | null;
  status: repo.ConnectionStatus;
  tested_at: Date;
  created_at: Date;
  ciphertext: unknown;
  iv: unknown;
  wrapped_dek: unknown;
  kek_version: number;
}

export async function connectionsForCalls(db: Db, accountId: string): Promise<CallConnection[]> {
  const own = await repo.listConnections(db, accountId);
  if (own.length > 0) return own;
  const rows = await db.query<PlatformRow>(`select * from app.workspace_ai_connections() order by role desc`);
  return rows.map(({ ciphertext, iv, wrapped_dek, kek_version, ...row }) => ({
    ...row,
    account_id: accountId,
    purpose: 'chat',
    secret_id: row.id,
    platformKey: {
      ciphertext: toBuffer(ciphertext),
      iv: toBuffer(iv),
      wrappedDek: toBuffer(wrapped_dek),
      kekVersion: Number(kek_version),
    },
  }));
}

export async function keyForCall(db: Db, keyring: Keyring, c: CallConnection): Promise<string> {
  return c.platformKey
    ? open(keyring, c.platformKey, platformKeyFor(c.id)).toString('utf8')
    : revealSecret(db, keyring, c.account_id, c.secret_id);
}

export async function setCallStatus(db: Db, c: CallConnection, status: repo.ConnectionStatus): Promise<void> {
  if (c.platformKey) await db.query(`select app.set_workspace_ai_status($1, $2)`, [c.id, status]);
  else await repo.setStatus(db, c.account_id, c.id, status, null);
}

/** `ai_usage` and the model list point to the account's own connections; one of the platform is not among them. */
export const ownConnectionId = (c: CallConnection): string | null => (c.platformKey ? null : c.id);

/** Model lists of the platform's connections, in this process only. A replaced key is a new connection. */
const platformModels = new Map<string, unknown>();

export async function cachedModels(db: Db, c: CallConnection): Promise<unknown> {
  return c.platformKey
    ? platformModels.get(c.id)
    : (await repo.readModelCache(db, c.account_id, c.id))?.models;
}

export async function cacheModels(
  db: Db,
  c: CallConnection,
  models: unknown,
  fetchedAt: Date,
): Promise<void> {
  if (c.platformKey) platformModels.set(c.id, models);
  else await repo.writeModelCache(db, { accountId: c.account_id, connectionId: c.id, models, fetchedAt });
}
