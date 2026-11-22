import { z } from 'zod';

import { jsonParam, type Db } from './db/types';
import { AppError } from './errors';
import { sha256Hex } from './crypto/hash';
import type { Clock } from './time/clock';

/**
 * Idempotency-Key handling (api-documentation.md §1): a creating POST stores its response for 24 h keyed by
 * (account, key) with a hash of the request body. Same key + same body → the stored response is replayed;
 * same key + different body → 409 IDEMPOTENCY_KEY_REUSED; a request still running → 409 CONFLICT.
 * Failed requests (thrown errors) release the key so the client can retry.
 * Stored responses must never contain secrets.
 */
export const IDEMPOTENCY_HEADER = 'idempotency-key';
export const IDEMPOTENCY_TTL_HOURS = 24;

export interface StoredResponse {
  status: number;
  body: unknown;
}

const keySchema = z.uuid();

/** Reads and validates the Idempotency-Key header (required on creating POSTs). */
export function readIdempotencyKey(request: Request): string {
  const key = request.headers.get(IDEMPOTENCY_HEADER);
  if (!key || !keySchema.safeParse(key).success) {
    throw new AppError('VALIDATION_FAILED', {
      fieldErrors: [{ field: 'Idempotency-Key', message: 'A UUID Idempotency-Key header is required.' }],
    });
  }
  return key;
}

export function requestHash(body: unknown): string {
  return sha256Hex(JSON.stringify(body ?? null));
}

export async function withIdempotency(
  db: Db,
  args: { accountId: string; key: string; requestHash: string; clock: Clock },
  run: () => Promise<StoredResponse>,
): Promise<StoredResponse & { replayed: boolean }> {
  const now = args.clock.now();
  const expiresAt = new Date(now.getTime() + IDEMPOTENCY_TTL_HOURS * 3600 * 1000);

  // Drop an expired record for this key, then try to claim the key.
  await db.query(`delete from ops.idempotency_key where account_id = $1 and key = $2 and expires_at <= $3`, [
    args.accountId,
    args.key,
    now,
  ]);
  const claimed = await db.query(
    `insert into ops.idempotency_key (account_id, key, request_hash, status, expires_at, created_at)
     values ($1, $2, $3, 'in_progress', $4, $5) on conflict (account_id, key) do nothing returning key`,
    [args.accountId, args.key, args.requestHash, expiresAt, now],
  );

  if (claimed.length === 0) {
    const [existing] = await db.query<{
      request_hash: string;
      status: string;
      response_status: number | null;
      response: { body?: unknown } | null;
    }>(
      `select request_hash, status, response_status, response from ops.idempotency_key where account_id = $1 and key = $2`,
      [args.accountId, args.key],
    );
    if (!existing) throw new AppError('CONFLICT');
    if (existing.request_hash !== args.requestHash) throw new AppError('IDEMPOTENCY_KEY_REUSED');
    if (existing.status !== 'completed' || existing.response_status === null) throw new AppError('CONFLICT');
    return { status: existing.response_status, body: existing.response?.body ?? null, replayed: true };
  }

  try {
    const result = await run();
    await db.query(
      `update ops.idempotency_key set status = 'completed', response_status = $3, response = $4::jsonb
       where account_id = $1 and key = $2`,
      [args.accountId, args.key, result.status, jsonParam({ body: result.body ?? null })],
    );
    return { ...result, replayed: false };
  } catch (error) {
    await db.query(`delete from ops.idempotency_key where account_id = $1 and key = $2`, [
      args.accountId,
      args.key,
    ]);
    throw error;
  }
}
