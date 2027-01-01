import { one, type Db } from '@/lib/db/types';

export interface TransferAckRow {
  provider: string;
  notice_version: number;
  acknowledged_at: Date;
}

export async function listAcks(db: Db, accountId: string): Promise<TransferAckRow[]> {
  return db.query<TransferAckRow>(
    `select provider, notice_version, acknowledged_at from public.data_transfer_ack
     where account_id = $1 order by acknowledged_at desc`,
    [accountId],
  );
}

export async function insertAck(
  db: Db,
  args: { accountId: string; provider: string; noticeVersion: number; at: Date },
): Promise<TransferAckRow> {
  await db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version, acknowledged_at)
     values ($1, $2, $3, $4) on conflict (account_id, provider, notice_version) do nothing`,
    [args.accountId, args.provider, args.noticeVersion, args.at],
  );
  const rows = await db.query<TransferAckRow>(
    `select provider, notice_version, acknowledged_at from public.data_transfer_ack
     where account_id = $1 and provider = $2 and notice_version = $3`,
    [args.accountId, args.provider, args.noticeVersion],
  );
  return one(rows);
}

export async function hasAck(
  db: Db,
  accountId: string,
  provider: string,
  noticeVersion: number,
): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.data_transfer_ack where account_id = $1 and provider = $2 and notice_version = $3`,
    [accountId, provider, noticeVersion],
  );
  return rows.length > 0;
}

// --- Retention and housekeeping (nightly job; data-model.md §5, RULE-036, RULE-072) ---------------------

/** RULE-072: security activity log entries are deleted 365 days after they were recorded (TC-188). */
export async function purgeActivityLog(db: Db, accountId: string, before: Date): Promise<number> {
  const rows = await db.query(
    `delete from public.activity_log where account_id = $1 and created_at <= $2 returning id`,
    [accountId, before],
  );
  return rows.length;
}

/** RULE-036: meeting audio chunks whose meeting passed `audio_delete_after` (keep_audio clears it). */
export async function dueMeetingAudio(
  db: Db,
  accountId: string,
  now: Date,
): Promise<{ id: string; meeting_id: string; storage_key: string; video_key: string | null }[]> {
  return db.query(
    `select c.id, c.meeting_id, c.storage_key, c.video_key from public.meeting_chunk c
     join public.meeting m on m.id = c.meeting_id and m.account_id = c.account_id
     where c.account_id = $1 and c.storage_key is not null
       and m.audio_delete_after is not null and m.audio_delete_after <= $2
     limit 500`,
    [accountId, now],
  );
}

export async function clearChunkAudio(db: Db, accountId: string, chunkId: string): Promise<void> {
  await db.query(
    `update public.meeting_chunk set storage_key = null, video_key = null, video_bytes = null,
       size_bytes = null, updated_at = now() where account_id = $1 and id = $2`,
    [accountId, chunkId],
  );
}

/**
 * Operational rows (data-model.md §5): finished jobs 30 days, expired idempotency keys, sign-in challenges,
 * re-auth grants and OAuth states, model-list cache older than its hour (TD-014), revoked or long-idle
 * sessions 30 days, AI usage counts after 24 months.
 */
export async function housekeepAccount(db: Db, accountId: string, now: Date): Promise<void> {
  const day = 86_400_000;
  const monthAgo = new Date(now.getTime() - 30 * day);
  await db.query(
    `delete from ops.job where account_id = $1 and status in ('succeeded', 'failed', 'cancelled', 'dead')
       and updated_at < $2`,
    [accountId, monthAgo],
  );
  await db.query(`delete from ops.idempotency_key where account_id = $1 and expires_at < $2`, [
    accountId,
    now,
  ]);
  // CR-018 RULE-099: a pending password save (sealed copy, at most 24 h) is never purged here; it ends through its
  // background check. A finished save stays 10 minutes after its result for API-129.
  await db.query(
    `delete from ops.auth_challenge where account_id = $1 and expires_at < $2
       and save_state is distinct from 'pending' and (save_finished_at is null or save_finished_at < $3)`,
    [accountId, now, new Date(now.getTime() - 10 * 60_000)],
  );
  await db.query(`delete from ops.oauth_pkce_state where account_id = $1 and expires_at < $2`, [
    accountId,
    now,
  ]);
  await db.query(
    `delete from ops.user_session where account_id = $1
       and (revoked_at < $2 or last_activity_at < $2)`,
    [accountId, monthAgo],
  );
  await db.query(`delete from ops.model_list_cache where account_id = $1 and fetched_at < $2`, [
    accountId,
    new Date(now.getTime() - 3_600_000),
  ]);
  await db.query(`delete from public.ai_usage where account_id = $1 and usage_month < $2::date`, [
    accountId,
    new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 24, 1)),
  ]);
}

/** Rows without an account: sign-in attempts 30 days, re-auth grants once expired, idle rate buckets. */
export async function housekeepGlobal(db: Db, now: Date): Promise<void> {
  const day = 86_400_000;
  await db.query(`delete from ops.login_attempt where created_at < $1`, [new Date(now.getTime() - 30 * day)]);
  await db.query(`delete from ops.reauth_grant where expires_at < $1`, [now]);
  await db.query(`delete from ops.rate_limit_bucket where refilled_at < $1`, [new Date(now.getTime() - day)]);
  await db.query(`delete from ops.auth_lockout where locked_until < $1`, [new Date(now.getTime() - day)]);
  // Telegram update ids are kept 7 days for de-duplication (moved here from the channels purge in C1).
  await db.query(`delete from public.inbound_event where received_at < $1`, [
    new Date(now.getTime() - 7 * day),
  ]);
}

/** CR-020 C2b: the role of the member this run belongs to; null outside a membership. */
export async function currentRole(db: Db): Promise<'owner' | 'admin' | 'member' | null> {
  const [row] = await db.query<{ role: 'owner' | 'admin' | 'member' | null }>(
    `select app.current_member_role() as role`,
  );
  return row?.role ?? null;
}
