import type { Db } from '@/lib/db/types';
import { jsonParam, one, toBuffer } from '@/lib/db/types';

export type Purpose = 'chat' | 'speech' | 'embedding';
export type Role = 'primary' | 'backup';
export type ConnectionStatus = 'active' | 'invalid' | 'out_of_credit';

export interface ConnectionRow {
  id: string;
  account_id: string;
  purpose: Purpose;
  role: Role;
  provider: string;
  label: string | null;
  key_last4: string;
  secret_id: string;
  base_url: string | null;
  status: ConnectionStatus;
  tested_at: Date;
  created_at: Date;
}

const COLUMNS = `id, account_id, purpose, role, provider, label, key_last4, secret_id, base_url, status, tested_at, created_at`;

export async function listConnections(db: Db, accountId: string): Promise<ConnectionRow[]> {
  return db.query<ConnectionRow>(
    `select ${COLUMNS} from public.ai_connection where account_id = $1 order by purpose, role, created_at`,
    [accountId],
  );
}

export async function findConnection(
  db: Db,
  accountId: string,
  id: string,
): Promise<ConnectionRow | undefined> {
  const [row] = await db.query<ConnectionRow>(
    `select ${COLUMNS} from public.ai_connection where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

export async function findByPurposeRole(
  db: Db,
  accountId: string,
  purpose: Purpose,
  role: Role,
): Promise<ConnectionRow | undefined> {
  const [row] = await db.query<ConnectionRow>(
    `select ${COLUMNS} from public.ai_connection where account_id = $1 and purpose = $2 and role = $3`,
    [accountId, purpose, role],
  );
  return row;
}

export async function insertConnection(
  db: Db,
  args: {
    accountId: string;
    purpose: Purpose;
    role: Role;
    provider: string;
    label: string | null;
    keyLast4: string;
    secretId: string;
    baseUrl: string | null;
    testedAt: Date;
  },
): Promise<ConnectionRow> {
  const rows = await db.query<ConnectionRow>(
    `insert into public.ai_connection (account_id, purpose, role, provider, label, key_last4, secret_id, base_url, status, tested_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, 'active', $9) returning ${COLUMNS}`,
    [
      args.accountId,
      args.purpose,
      args.role,
      args.provider,
      args.label,
      args.keyLast4,
      args.secretId,
      args.baseUrl,
      args.testedAt,
    ],
  );
  return one(rows);
}

export async function updateConnection(
  db: Db,
  accountId: string,
  id: string,
  values: { label?: string | null; role?: Role },
): Promise<void> {
  if (values.label !== undefined) {
    await db.query(`update public.ai_connection set label = $3 where account_id = $1 and id = $2`, [
      accountId,
      id,
      values.label,
    ]);
  }
  if (values.role !== undefined) {
    await db.query(`update public.ai_connection set role = $3 where account_id = $1 and id = $2`, [
      accountId,
      id,
      values.role,
    ]);
  }
}

export async function setStatus(
  db: Db,
  accountId: string,
  id: string,
  status: ConnectionStatus,
  testedAt: Date | null,
): Promise<void> {
  await db.query(
    `update public.ai_connection set status = $3, tested_at = coalesce($4, tested_at) where account_id = $1 and id = $2`,
    [accountId, id, status, testedAt],
  );
}

export async function deleteConnection(db: Db, accountId: string, id: string): Promise<void> {
  await db.query(`delete from public.ai_connection where account_id = $1 and id = $2`, [accountId, id]);
}

// --- OpenRouter PKCE state ------------------------------------------------------------------------------

export async function insertPkceState(
  db: Db,
  args: {
    stateHash: string;
    accountId: string;
    sessionId: string;
    verifier: Buffer;
    purpose: Purpose;
    role: Role;
    expiresAt: Date;
    now: Date;
  },
): Promise<void> {
  await db.query(
    `insert into ops.oauth_pkce_state (state_hash, account_id, session_id, verifier_ciphertext, purpose, role, expires_at, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      args.stateHash,
      args.accountId,
      args.sessionId,
      args.verifier,
      args.purpose,
      args.role,
      args.expiresAt,
      args.now,
    ],
  );
}

/** Takes (deletes and returns) a live state bound to this session: single use. */
export async function takePkceState(
  db: Db,
  args: { stateHash: string; accountId: string; sessionId: string; now: Date },
): Promise<{ verifier: Buffer; purpose: Purpose; role: Role } | undefined> {
  const [row] = await db.query<{
    verifier_ciphertext: unknown;
    purpose: Purpose;
    role: Role;
    expires_at: Date;
  }>(
    `delete from ops.oauth_pkce_state where state_hash = $1 and account_id = $2 and session_id = $3
       and app_request is null
     returning verifier_ciphertext, purpose, role, expires_at`,
    [args.stateHash, args.accountId, args.sessionId],
  );
  if (!row || new Date(row.expires_at) <= args.now) return undefined;
  return { verifier: toBuffer(row.verifier_ciphertext), purpose: row.purpose, role: row.role };
}

// --- Model-list cache (API-021: 1 hour per connection) -----------------------------------------------------

export async function readModelCache(
  db: Db,
  accountId: string,
  connectionId: string,
): Promise<{ models: unknown; fetchedAt: Date } | undefined> {
  const [row] = await db.query<{ models: unknown; fetched_at: Date }>(
    `select models, fetched_at from ops.model_list_cache where account_id = $1 and connection_id = $2`,
    [accountId, connectionId],
  );
  return row ? { models: row.models, fetchedAt: new Date(row.fetched_at) } : undefined;
}

export async function writeModelCache(
  db: Db,
  args: { accountId: string; connectionId: string; models: unknown; fetchedAt: Date },
): Promise<void> {
  await db.query(
    `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at) values ($1, $2, $3::jsonb, $4)
     on conflict (connection_id) do update set models = excluded.models, fetched_at = excluded.fetched_at`,
    [args.connectionId, args.accountId, jsonParam(args.models), args.fetchedAt],
  );
}
