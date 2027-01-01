import { z } from 'zod';

import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { decodeCursor, encodeCursor, numberedPage, pageNumberSchema, type Paging } from '@/lib/pagination';
import { localDateRange } from '@/lib/time/local';
import { DEFAULT_TIME_ZONE } from '@/lib/time/zones';

/**
 * Security activity log view (US-057, FR-067, API-105): sign-ins, failed sign-ins, lockouts, key and channel
 * changes, exports, deletions and settings changes, newest first, with hashed IPs only and no content.
 * Entries are deleted 365 days after they were recorded (RULE-072, nightly retention).
 *
 * CR-012 (FR-105, US-071, D-11): optional filters by event kind and by local dates in the owner's time zone (both
 * inclusive), and the order (`desc` newest first, the default, or `asc`). The filters run in the database over the
 * whole log; the cursor carries them, so every page keeps them.
 */
export interface ActivityEntry {
  id: string;
  event: string;
  createdAt: string;
  ipHash: string | null;
  userAgent: string | null;
  metadata: Record<string, string | number | boolean>;
}

/** openapi.yaml `ActivityEvent` (CR-012), in the contract's order. */
export const ACTIVITY_EVENTS = [
  'sign_in',
  'sign_in_failed',
  'lockout',
  'mfa_enrolled',
  'mfa_disabled',
  'sign_out',
  'key_added',
  'key_removed',
  'channel_linked',
  'channel_unlinked',
  'export_requested',
  'export_downloaded',
  'export_cancelled',
  'delete_everything',
  'settings_changed',
  'agent_deleted',
  'password_changed',
  'password_reset',
  'mfa_backup_code_used',
  'mfa_backup_codes_created',
  'app_connected',
  'app_disconnected',
  'app_event_changed',
  'app_mail_sent',
] as const;
export type ActivityEvent = (typeof ACTIVITY_EVENTS)[number];

/** API-105 query (openapi.yaml): `event` may repeat; dates are `YYYY-MM-DD` local dates. */
export const activityQuerySchema = z.strictObject({
  cursor: z.string().optional(),
  page: pageNumberSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
  event: z.array(z.enum(ACTIVITY_EVENTS)).min(1).max(ACTIVITY_EVENTS.length).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  order: z.enum(['desc', 'asc']).optional(),
});
export type ActivityQuery = z.output<typeof activityQuerySchema>;

/** The filters a page uses (normalised: kinds sorted and unique, order always set). */
export interface ActivityFilters {
  events: ActivityEvent[] | null;
  from: string | null;
  to: string | null;
  order: 'desc' | 'asc';
}

function normalise(query: Partial<Pick<ActivityQuery, 'event' | 'from' | 'to' | 'order'>>): ActivityFilters {
  return {
    events: query.event ? [...new Set(query.event)].sort() : null,
    from: query.from ?? null,
    to: query.to ?? null,
    order: query.order ?? 'desc',
  };
}

const sameFilters = (a: ActivityFilters, b: ActivityFilters) => JSON.stringify(a) === JSON.stringify(b);

function cursorError(message: string): AppError {
  return new AppError('VALIDATION_FAILED', { fieldErrors: [{ field: 'cursor', message }] });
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

  /**
   * API-105. With a cursor, the filters of the first page apply; filters sent again must be the same, else
   * `400 VALIDATION_FAILED` (field `cursor`). `from` after `to` → `400` (field `from`).
   */
  async list(
    accountId: string,
    query: Partial<Omit<ActivityQuery, 'limit'>> & { limit: number },
  ): Promise<{
    items: ActivityEntry[];
    nextCursor: string | null;
    filters: ActivityFilters;
    paging?: Paging;
  }> {
    const sent = query.event !== undefined || query.from !== undefined || query.to !== undefined;
    let filters = normalise(query);
    let after: { at: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      const { at, id, f } = decodeCursor(query.cursor);
      if (typeof at !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(at))) {
        throw cursorError('Invalid cursor.');
      }
      // Cursors from before CR-012 carry no filters: the default view.
      const carried = f === undefined ? normalise({}) : this.readFilters(f);
      if ((sent || query.order !== undefined) && !sameFilters(carried, filters)) {
        throw cursorError('The cursor belongs to other filters.');
      }
      filters = carried;
      after = { at, id };
    }
    if (filters.from && filters.to && filters.from > filters.to) {
      throw new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'from', message: 'The first date is after the last date.' }],
      });
    }
    const zone = filters.from || filters.to ? await this.timeZone(accountId) : DEFAULT_TIME_ZONE;
    const { start, end } = localDateRange(filters.from ?? undefined, filters.to ?? undefined, zone);
    const asc = filters.order === 'asc';
    const matches = `account_id = $1
         and ($2::text[] is null or event = any($2::text[]))
         and ($3::timestamptz is null or created_at >= $3::timestamptz)
         and ($4::timestamptz is null or created_at < $4::timestamptz)`;
    const values = [accountId, filters.events, start, end];
    const { offset, paged } = await numberedPage(query, async () => {
      const [row] = await this.deps.db.query<{ n: number }>(
        `select count(*)::int as n from public.activity_log where ${matches}`,
        values,
      );
      return row?.n ?? 0;
    });
    const rows = await this.deps.db.query<{
      id: string;
      event: string;
      created_at: Date;
      ip_hash: string | null;
      user_agent: string | null;
      metadata: unknown;
    }>(
      `select id, event, created_at, ip_hash, user_agent, metadata from public.activity_log
       where ${matches}
         and ($5::timestamptz is null or (created_at, id) ${asc ? '>' : '<'} ($5::timestamptz, $6::uuid))
       order by created_at ${asc ? 'asc' : 'desc'}, id ${asc ? 'asc' : 'desc'} limit $7 offset $8`,
      [...values, after?.at ?? null, after?.id ?? null, query.limit + 1, offset],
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
      nextCursor: last
        ? encodeCursor({
            at: new Date(last.created_at).toISOString(),
            id: last.id,
            f: JSON.stringify(filters),
          })
        : null,
      filters,
      ...paged,
    };
  }

  private readFilters(raw: unknown): ActivityFilters {
    let value: unknown;
    try {
      value = typeof raw === 'string' ? JSON.parse(raw) : undefined;
    } catch {
      value = undefined;
    }
    const parsed = z
      .strictObject({
        events: z.array(z.enum(ACTIVITY_EVENTS)).max(ACTIVITY_EVENTS.length).nullable(),
        from: z.iso.date().nullable(),
        to: z.iso.date().nullable(),
        order: z.enum(['desc', 'asc']),
      })
      .safeParse(value);
    if (!parsed.success) throw cursorError('Invalid cursor.');
    return parsed.data;
  }

  private async timeZone(accountId: string): Promise<string> {
    const [row] = await this.deps.db.query<{ time_zone: string }>(
      `select coalesce((select app.current_time_zone()), time_zone) as time_zone from public.owner_settings where account_id = $1`,
      [accountId],
    );
    return row?.time_zone ?? DEFAULT_TIME_ZONE;
  }
}
