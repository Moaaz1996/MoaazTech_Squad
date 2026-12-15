import type { Db } from '@/lib/db/types';

/**
 * Every table that holds an account's data, in a delete order that respects the foreign keys (children
 * first, or parents whose children cascade). "Delete everything" (RULE-062) empties all of them in one
 * transaction; the integration test scans every table with an `account_id` column and fails when a new table
 * is missing here or in KEPT_AFTER_DELETE.
 */
export const PURGE_ORDER = [
  // Queues and operational state
  'ops.channel_action',
  'ops.channel_inbound',
  'ops.job',
  'ops.idempotency_key',
  'ops.oauth_pkce_state',
  'ops.auth_email_code',
  'ops.auth_challenge',
  'ops.model_list_cache',
  'ops.model_price',
  'ops.web_search_usage',
  // Notifications (deliveries cascade) and reports
  'public.notification_delivery',
  'public.notification',
  'public.proposal',
  'public.daily_report',
  // Channels: links before the secrets that hold their chat ids
  'public.channel_link',
  'public.link_code',
  // Coordinator, tracking, meetings
  'public.reminder',
  'public.task',
  'public.note',
  'public.reported_item',
  'public.task_run',
  'public.scheduled_task',
  'public.mom',
  'public.meeting_chunk',
  'public.meeting',
  // Conversations and knowledge
  'public.message_citation',
  'public.message_document',
  'public.answer_rating',
  'public.kb_item_agent',
  'public.kb_item',
  'public.document_chunk',
  'public.document_agent',
  'public.document',
  'public.chat_turn',
  'public.message',
  'public.thread',
  // Agents (aliases and instruction versions), usage, keys
  'public.agent_alias',
  'public.agent_instruction_version',
  'public.agent',
  'public.ai_usage',
  'public.budget_alert',
  'public.ai_connection',
  'secure.secret',
  // Settings and history
  'public.data_transfer_ack',
  'public.notification_preference',
  'public.export_job',
  'public.deletion_request',
  'public.activity_log',
  'public.owner_settings',
] as const;

/**
 * What stays after "delete everything", and why. Everything else with an `account_id` is empty.
 * - the account, the owner's user and the current session: the owner stays signed in and can sign in again;
 * - default settings, notification choices and the 8 built-in agents (as for a new owner, nothing of theirs);
 * - the deletion receipt (backups purged by …) and the single `delete_everything` activity entry;
 * - the background job that removes the stored files.
 */
export const KEPT_AFTER_DELETE = [
  'public.app_user',
  'ops.user_session',
  'public.owner_settings',
  'public.notification_preference',
  'public.agent',
  'public.agent_alias',
  'public.agent_instruction_version',
  'public.deletion_request',
  'public.activity_log',
  'ops.job',
] as const;

/** RULE-062: removes every row of the account except the current session. Runs inside the caller's transaction. */
export async function purgeAccountData(
  db: Db,
  accountId: string,
  keepSessionId: string | null,
): Promise<void> {
  // Settings point at connections, agents at connections and channel links at threads: clear those first.
  await db.query(`update public.owner_settings set light_model_connection_id = null where account_id = $1`, [
    accountId,
  ]);
  // CR-012 (RULE-081): the app_user row stays (KEPT_AFTER_DELETE), but the display name is the owner's data.
  // CR-017 (RULE-093, SEC-023): the sign-in settings (`totp_enabled` and the provider's factor) are never touched
  // by "delete everything"; the CR-016 reset to "on" is gone with the never-applied column.
  await db.query(`update public.app_user set display_name = null where account_id = $1`, [accountId]);
  for (const table of PURGE_ORDER) {
    await db.query(`delete from ${table} where account_id = $1`, [accountId]);
  }
  await db.query(
    `delete from ops.user_session where account_id = $1 and ($2::uuid is null or id <> $2::uuid)`,
    [accountId, keepSessionId],
  );
}
