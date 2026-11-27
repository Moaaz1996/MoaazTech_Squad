import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { decodeCursor, encodeCursor } from '@/lib/pagination';

/**
 * Security activity log view (US-057, FR-067, API-105): sign-ins, failed sign-ins, lockouts, key and channel
 * changes, exports, deletions and settings changes, newest first, with hashed IPs only and no content.
 * Entries are deleted 365 days after they were recorded (RULE-072, nightly retention).
 */
export interface ActivityEntry {
  id: string;
  event: string;
  createdAt: string;
  ipHash: string | null;
  userAgent: string | null;
  metadata: Record<string, string | number | boolean>;
}

/** Only scalar metadata values are shown (the contract allows strings, numbers and booleans). */
function scalars(metadata: unknown): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  if (metadata && typeof metadata === 'object' && !Array.isArray(metadata)) {
    for (const [key, value] of Object.entries(metadata)) {
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
        out[key] = value;
    }
  }
  return out;
}

export class ActivityLogService {
  constructor(private readonly deps: { db: Db }) {}

  async list(
    accountId: string,
    query: { cursor?: string; limit: number },
  ): Promise<{ items: ActivityEntry[]; nextCursor: string | null }> {
    let after: { at: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      const { at, id } = decodeCursor(query.cursor);
      if (typeof at !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(at))) {
        throw new AppError('VALIDATION_FAILED', {
          fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }],
        });
      }
      after = { at, id };
    }
    const rows = await this.deps.db.query<{
      id: string;
      event: string;
      created_at: Date;
      ip_hash: string | null;
      user_agent: string | null;
      metadata: unknown;
    }>(
      `select id, event, created_at, ip_hash, user_agent, metadata from public.activity_log
       where account_id = $1 and ($2::timestamptz is null or (created_at, id) < ($2::timestamptz, $3::uuid))
       order by created_at desc, id desc limit $4`,
      [accountId, after?.at ?? null, after?.id ?? null, query.limit + 1],
    );
    const items = rows.slice(0, query.limit).map((r) => ({
      id: r.id,
      event: r.event,
      createdAt: new Date(r.created_at).toISOString(),
      ipHash: r.ip_hash,
      userAgent: r.user_agent,
      metadata: scalars(r.metadata),
    }));
    const last = rows.length > query.limit ? rows[query.limit - 1] : undefined;
    return {
      items,
      nextCursor: last ? encodeCursor({ at: new Date(last.created_at).toISOString(), id: last.id }) : null,
    };
  }
}
