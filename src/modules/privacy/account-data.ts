import type { Db } from '@/lib/db/types';
import { DELETE_CATEGORIES, type DeleteCategory } from '@/lib/delete-categories';
import type { JobKind } from '@/lib/jobs';
import { STORAGE_PREFIX } from '@/lib/storage/object-store';

export { DELETE_CATEGORIES, type DeleteCategory } from '@/lib/delete-categories';

/**
 * "Delete everything" by category (CR-017 RULE-093, CR-017 §3.7, data-model.md §2.10; RULE-062 when every category is
 * ticked). Every table that holds account data belongs to exactly one category, or to one of the lists below
 * (NEVER_REMOVED, ALWAYS_CLEARED, CLEARED_BY_JOB_KIND). Three tables are split by row between two categories (a
 * documented rule each, SPLIT_TABLES). The guard tests (`account-data.test.ts`, TC-348, EC-127) fail when a table is
 * added to the schema or to PURGE_ORDER without a category, and when a job kind has no rule.
 *
 * Runs inside the caller's transaction. Nothing outside the ticked categories is deleted; the effects on data that
 * stays (EC-147) come from the foreign keys (set null) and from the two steps in `purgeCategories` (knowledge of
 * removed custom agents to the Trash, a pending export cancelled).
 */

/** One delete statement of the plan: `delete from <table> where account_id = $1 [and <where>]`. */
interface PurgeStep {
  category: DeleteCategory;
  table: string;
  /** Extra condition; `$2` is the ids of the secrets that held Telegram chat ids when the deletion started. */
  where?: string;
}

const CONTEXT_DOCUMENT = `document_id in (select d.id from public.document d where d.account_id = $1 and d.purpose = 'context')`;
const KNOWLEDGE_DOCUMENT = `document_id in (select d.id from public.document d where d.account_id = $1 and d.purpose <> 'context')`;

/**
 * The fixed order (children first, or parents whose children cascade; secrets after the rows that point at them).
 * Only the steps of ticked categories run.
 */
const PURGE_PLAN: readonly PurgeStep[] = [
  // Telegram queues and AI caches
  { category: 'telegram', table: 'ops.channel_action' },
  { category: 'telegram', table: 'ops.channel_inbound' },
  { category: 'ai_connections', table: 'ops.oauth_pkce_state' },
  { category: 'ai_connections', table: 'ops.model_list_cache' },
  { category: 'ai_connections', table: 'ops.model_price' },
  { category: 'ai_connections', table: 'ops.web_search_usage' },
  // Notifications (deliveries cascade), suggestions, reports
  { category: 'notifications', table: 'public.notification_delivery' },
  { category: 'notifications', table: 'public.notification' },
  { category: 'knowledge', table: 'public.proposal' },
  { category: 'reports_tracking', table: 'public.daily_report' },
  // Channels: links before the secrets that hold their chat ids
  { category: 'telegram', table: 'public.channel_link' },
  { category: 'telegram', table: 'public.link_code' },
  // CR-043: which event belongs to an entry; also goes with its task or reminder. The events themselves stay in the calendar.
  { category: 'telegram', table: 'public.calendar_link' },
  // CR-035: the person's connections with Microsoft and Google; their keys go with them (a trigger), open cards too
  { category: 'telegram', table: 'public.app_connection' },
  { category: 'telegram', table: 'public.app_recipient' },
  // Coordinator, tracking, meetings
  { category: 'reminders', table: 'public.reminder' },
  { category: 'notes_tasks', table: 'public.task' },
  { category: 'notes_tasks', table: 'public.note' },
  { category: 'reports_tracking', table: 'public.reported_item' },
  { category: 'reports_tracking', table: 'public.task_run' },
  { category: 'reports_tracking', table: 'public.scheduled_task' },
  { category: 'meetings', table: 'public.mom' },
  { category: 'meetings', table: 'public.meeting_chunk' },
  { category: 'meetings', table: 'public.meeting' },
  // Conversations and knowledge (knowledge items before files: an item's source link is cleared, not refused)
  { category: 'chats', table: 'public.message_citation' },
  { category: 'chats', table: 'public.message_document' },
  { category: 'chats', table: 'public.answer_rating' },
  { category: 'chats', table: 'public.app_action' },
  { category: 'knowledge', table: 'public.kb_item_agent' },
  { category: 'knowledge', table: 'public.kb_item_member' },
  { category: 'knowledge', table: 'public.kb_item' },
  // CR-032 (RULE-165): what the agents remember about this person (Row Level Security: never another member's row)
  { category: 'knowledge', table: 'public.agent_memory' },
  { category: 'chats', table: 'public.document_chunk', where: CONTEXT_DOCUMENT },
  // CR-035: where a copy came from (OneDrive, Google Drive)
  { category: 'chats', table: 'public.document_source', where: CONTEXT_DOCUMENT },
  { category: 'knowledge', table: 'public.document_source', where: KNOWLEDGE_DOCUMENT },
  { category: 'knowledge', table: 'public.document_chunk', where: KNOWLEDGE_DOCUMENT },
  { category: 'knowledge', table: 'public.document_agent' },
  { category: 'knowledge', table: 'public.document_member' },
  { category: 'chats', table: 'public.document', where: `purpose = 'context'` },
  { category: 'knowledge', table: 'public.document', where: `purpose <> 'context'` },
  { category: 'chats', table: 'public.chat_turn' },
  { category: 'chats', table: 'public.message' },
  { category: 'chats', table: 'public.thread' },
  // Usage, connections, then the secrets
  { category: 'ai_connections', table: 'public.ai_usage' },
  { category: 'ai_connections', table: 'public.budget_alert' },
  { category: 'ai_connections', table: 'public.ai_connection' },
  { category: 'telegram', table: 'secure.secret', where: 'id = any($2::uuid[])' },
  {
    category: 'ai_connections',
    table: 'secure.secret',
    where: 'id <> all($2::uuid[]) and id not in (select app.linked_secrets())',
  },
  // Settings and history
  { category: 'preferences', table: 'public.data_transfer_ack' },
  { category: 'preferences', table: 'public.notification_preference' },
  { category: 'exports', table: 'public.export_job' },
  { category: 'activity_log', table: 'public.activity_log' },
  // CR-020 C2b: the owner's own language, time zone and appearance (Row Level Security: never another member's row)
  { category: 'preferences', table: 'public.member_settings' },
  { category: 'preferences', table: 'public.owner_settings' },
];

/** Every table any category deletes from, in delete order (the guard test compares it with the schema). */
export const PURGE_ORDER: readonly string[] = [...new Set(PURGE_PLAN.map((s) => s.table))];

/** The tables of each category (what its tick box removes). */
export const CATEGORY_TABLES = Object.fromEntries(
  DELETE_CATEGORIES.map((c) => [
    c,
    [...new Set(PURGE_PLAN.filter((s) => s.category === c).map((s) => s.table))],
  ]),
) as unknown as Readonly<Record<DeleteCategory, readonly string[]>>;

/**
 * Tables split by row between two categories, with the rule (EC-127: still exactly one category per row).
 * The integration test checks on data in every area that the rules leave no row out and take no row twice.
 */
export const SPLIT_TABLES: Readonly<Record<string, Partial<Record<DeleteCategory, string>>>> = {
  'public.document': { chats: 'chat attachments (purpose context)', knowledge: 'knowledge files' },
  'public.document_chunk': { chats: 'text of chat attachments', knowledge: 'text of knowledge files' },
  'public.document_source': {
    chats: 'where chat attachments came from',
    knowledge: 'where knowledge files came from',
  },
  'secure.secret': {
    telegram: 'chat ids of Telegram links, keys of connected apps',
    ai_connections: 'every other secret (AI keys)',
  },
};

/** Never removed by "Delete everything" (no tick box), and why (RULE-093, Q-22, SEC-023). */
export const NEVER_REMOVED: Readonly<Record<string, string>> = {
  // C1: the person (`app_user`, `identity.login`) is not account data any more and is never touched; only the
  // display name is a preference. The membership and the plan limits belong to the account itself.
  'public.membership': 'who belongs to the account and with which role (the person is never removed)',
  'public.account_limit': 'the plan limits of the account (set by the platform)',
  'public.account_subscription': 'the trial or plan of the account (set by the platform)',
  'public.account_place': 'the places of the organization and their limits (like the membership)',
  'public.agent_member': 'which members may use an agent (like the membership)',
  'public.account_place_usage':
    'what each place used this month; deleting data gives nothing back (RULE-139)',
  'public.account_addon': 'the add-ons of the account, like its plan (set by the platform; RULE-135)',
  'public.account_search_usage': 'the web searches of the month; deleting data gives nothing back (RULE-131)',
  'ops.search_reservation': 'one row without content for each web search, gone after 90 days (RULE-131)',
  'public.invitation': 'who was invited, with which role (like the membership)',
  'public.ownership_transfer': 'offers of the ownership (like the membership)',
  'ops.user_session': 'no session is signed out (Q-22)',
  'ops.auth_challenge': 'sign-in, change-password and reset attempts (sign-in data)',
  'ops.auth_email_code': 'e-mailed codes (sign-in data)',
  'public.deletion_request': 'the deletion receipts',
  'ops.error_event': 'error codes without any content, for the staff; gone after 7 days (RULE-125)',
  // CR-020 C5 (RULE-114, RULE-146): the category Agents resets the settings of the agents (AgentService.resetSettings).
  'public.agent':
    'agents belong to the platform and a choice is final; only model, colour and on/off are reset',
  'public.agent_alias': 'the names of the platform agents',
  'public.agent_instruction_version': 'not used since the catalogue (TD-083)',
};

/** Cleared on every deletion, whatever is ticked: stored API answers for retries may hold removed content. */
export const ALWAYS_CLEARED: readonly string[] = ['ops.idempotency_key'];

/** Handled per job kind (JOB_CANCEL_RULES): jobs of removed categories are cancelled, never deleted. */
export const CLEARED_BY_JOB_KIND: readonly string[] = ['ops.job'];

/** What stays after "Select all" (every category ticked) besides the never-removed tables, and why. */
export const KEPT_AFTER_DELETE = [
  ...Object.keys(NEVER_REMOVED),
  // Defaults re-created as for a new owner: settings in the current language, notification choices
  'public.owner_settings',
  'public.notification_preference',
  // The new "Delete everything" entry and the background job that removes the stored files
  'public.activity_log',
  'ops.job',
] as const;

/** A queued job that points at an item: cancelled when the item is gone after the purge. */
interface ItemRef {
  key: string;
  table: string;
}

/**
 * SEC-046: a queued `notification.deliver` job whose notification is about an item of the category (its
 * `notification.source_type`): cancelled, so nothing about removed data is sent afterwards by e-mail or Telegram
 * (RULE-093). The notification itself stays in the centre unless Notifications is ticked (CR-017 §3.7).
 */
interface DeliveryRef {
  deliveryAbout: readonly string[];
}

type JobRef = ItemRef | DeliveryRef;

/**
 * RULE-093 "jobs and deliveries of the removed categories are cancelled": for each job kind, the categories that
 * cancel it, always (`true`) or only when the item it points at was removed (a job of a kept knowledge file is not
 * cancelled when only Chats is ticked), or, for a delivery, only when its notification is about the category's data
 * (SEC-046). `never`: sign-in, maintenance and the deletion itself. `any`: every deletion
 * (a pending export is always cancelled, EC-150).
 */
export const JOB_CANCEL_RULES: Readonly<
  Record<JobKind, 'never' | 'any' | Partial<Record<DeleteCategory, true | JobRef>>>
> = {
  'notification.deliver': {
    notifications: true,
    chats: { deliveryAbout: ['thread_purge'] },
    reminders: { deliveryAbout: ['reminder'] },
    meetings: { deliveryAbout: ['meeting'] },
    reports_tracking: { deliveryAbout: ['daily_report', 'task_run'] },
    telegram: { deliveryAbout: ['channel_link'] },
  },
  'email.lockout': 'never',
  'auth.revoke_sessions': 'never',
  'auth.password_save_check': 'never',
  'chat.run_thread': { chats: true },
  'document.extract': {
    chats: { key: 'documentId', table: 'public.document' },
    knowledge: { key: 'documentId', table: 'public.document' },
  },
  'document.replace': {
    chats: { key: 'documentId', table: 'public.document' },
    knowledge: { key: 'documentId', table: 'public.document' },
  },
  'document.copy_object': {
    chats: { key: 'documentId', table: 'public.document' },
    knowledge: { key: 'documentId', table: 'public.document' },
  },
  'kb.from_document': { knowledge: true, chats: { key: 'documentId', table: 'public.document' } },
  'kb.chat_check': { chats: true, knowledge: true },
  'memory.learn': { chats: true, knowledge: true },
  'maintenance.nightly': 'never',
  'maintenance.hourly': 'never',
  'reminder.fire': { reminders: true },
  // CR-043: a look finds nothing to do once the entries are gone.
  'calendar.look': { reminders: true, notes_tasks: true },
  'meeting.idle_check': { meetings: true },
  'meeting.split': { meetings: true },
  'meeting.transcribe_chunk': { meetings: true },
  'meeting.finalize': { meetings: true },
  'report.daily': { reports_tracking: true },
  'scheduled_task.run': { reports_tracking: true },
  // EC-148: a Telegram message that arrived before the confirmation would start a new chat afterwards.
  'telegram.inbound': { telegram: true, chats: true },
  'telegram.reply': { telegram: true, chats: { key: 'messageId', table: 'public.message' } },
  'telegram.kb_question': {
    telegram: true,
    knowledge: true,
    chats: { key: 'messageId', table: 'public.message' },
  },
  'privacy.export': 'any',
  'privacy.delete_everything': 'never',
};

/** The storage prefixes of the account (ADR-006) and the categories that own every object under each. */
const STORAGE_OWNERS: readonly { prefix: string; categories: readonly DeleteCategory[] }[] = [
  { prefix: STORAGE_PREFIX.documents, categories: ['chats', 'knowledge'] },
  { prefix: STORAGE_PREFIX.docText, categories: ['chats', 'knowledge'] },
  { prefix: STORAGE_PREFIX.meetingAudio, categories: ['meetings'] },
  { prefix: STORAGE_PREFIX.meetingText, categories: ['meetings'] },
  { prefix: STORAGE_PREFIX.exports, categories: ['exports'] },
];

/**
 * What the background job deletes from storage. A prefix owned only by ticked categories is swept whole (as RULE-062,
 * also files a job that was still running writes later, SEC-002). A prefix shared with a kept category (documents
 * when only Chats or only Knowledge is ticked; exports when Data exports is not ticked but a pending export was
 * cancelled) is swept per removed item: `itemPrefixes` holds `<prefix><account>/<item id>` of each removed item.
 * DEF-041: in an organization every prefix also holds files of the other members, so only removed items are swept.
 */
export interface SweepPlan {
  whole: string[];
  itemPrefixes: string[];
}

export function sweepPlan(
  accountId: string,
  categories: readonly DeleteCategory[],
  itemPrefixes: string[],
  organization: boolean,
): SweepPlan {
  if (organization) return { whole: [], itemPrefixes };
  const ticked = new Set(categories);
  const whole = STORAGE_OWNERS.filter((o) => o.categories.every((c) => ticked.has(c))).map(
    (o) => `${o.prefix}${accountId}/`,
  );
  return { whole, itemPrefixes: itemPrefixes.filter((p) => !whole.some((w) => p.startsWith(w))) };
}

/** True when `key` belongs to one of the removed items (`<prefix><account>/<id>`, then `/`, `.` or the end). */
export function keyOfRemovedItem(key: string, itemPrefixes: ReadonlySet<string>): boolean {
  const item = /^([a-z-]+\/[0-9a-f-]{36}\/[^/.]+)(?:[/.]|$)/.exec(key)?.[1];
  return item !== undefined && itemPrefixes.has(item);
}

export interface PurgeResult {
  /** `deletion_request.sweep_prefixes`: storage items of removed rows under a prefix shared with a kept category. */
  itemPrefixes: string[];
  /** EC-150: a queued or building export was cancelled (Data exports not ticked). */
  exportCancelled: boolean;
}

/**
 * RULE-093: removes the rows of the ticked categories (CR-017 §3.7), with their dependent clean-ups, and cancels
 * the jobs of removed categories and a pending export. Never touches sessions, sign-in data or the identity
 * provider's factor (SEC-023). The defaults of a new owner are re-created by the caller (Preferences, Agents).
 */
export async function purgeCategories(
  db: Db,
  accountId: string,
  categories: readonly DeleteCategory[],
  now: Date,
): Promise<PurgeResult> {
  const ticked = new Set(categories);
  const has = (c: DeleteCategory) => ticked.has(c);
  const itemPrefixes = await removedItemPrefixes(db, accountId, ticked);

  // Secrets that hold Telegram chat ids, read before the links go (the split rule of `secure.secret`).
  const linkSecrets = (
    await db.query<{ id: string }>(
      `select chat_secret_id as id from public.channel_link where account_id = $1 and chat_secret_id is not null`,
      [accountId],
    )
  ).map((r) => r.id);

  // EC-150: a pending export may already hold removed data; it is cancelled whatever is ticked.
  let exportCancelled = false;
  if (!has('exports')) {
    const cancelled = await db.query<{ id: string }>(
      `update public.export_job set status = 'cancelled', updated_at = $2
       where account_id = $1 and status in ('queued', 'building') returning id`,
      [accountId, now],
    );
    exportCancelled = cancelled.length > 0;
    for (const row of cancelled) itemPrefixes.push(`${STORAGE_PREFIX.exports}${accountId}/${row.id}`);
  }

  if (has('ai_connections')) {
    // Settings point at connections (the foreign key would clear it too; explicit, as before CR-017).
    await db.query(
      `update public.owner_settings set light_model_connection_id = null where account_id = $1`,
      [accountId],
    );
  }

  for (const step of PURGE_PLAN) {
    if (!has(step.category)) continue;
    const params: unknown[] = step.where?.includes('$2') ? [accountId, linkSecrets] : [accountId];
    await db.query(
      `delete from ${step.table} where account_id = $1${step.where ? ` and ${step.where}` : ''}`,
      params,
    );
  }
  // CR-012 (RULE-081): the app_user row is never removed, but the display name is a preference.
  if (has('preferences')) {
    await db.query(`update public.app_user set display_name = null where id = app.current_user_id()`);
  }
  await db.query(`delete from ops.idempotency_key where account_id = $1 and status = 'completed'`, [
    accountId,
  ]);
  await cancelJobs(db, accountId, ticked, now);
  return { itemPrefixes, exportCancelled };
}

/** Storage items of the rows about to be removed, under a prefix that a kept category shares. */
async function removedItemPrefixes(
  db: Db,
  accountId: string,
  ticked: ReadonlySet<DeleteCategory>,
): Promise<string[]> {
  const out: string[] = [];
  // DEF-041: in an organization every prefix is shared, with the other members (Row Level Security: only the rows that
  // are really removed are seen here).
  const [account] = await db.query<{ type: string }>(`select type from public.account where id = $1`, [
    accountId,
  ]);
  const organization = account?.type === 'organization';
  const add = async (table: string, prefixes: string[]) => {
    const rows = await db.query<{ id: string }>(`select id from ${table} where account_id = $1`, [accountId]);
    for (const { id } of rows) out.push(...prefixes.map((p) => `${p}${accountId}/${id}`));
  };
  if (organization && ticked.has('meetings')) {
    await add('public.meeting', [STORAGE_PREFIX.meetingAudio, STORAGE_PREFIX.meetingText]);
  }
  if (organization && ticked.has('exports')) await add('public.export_job', [STORAGE_PREFIX.exports]);
  const [chats, knowledge] = [ticked.has('chats'), ticked.has('knowledge')];
  if (organization ? chats || knowledge : chats !== knowledge) {
    const rows = await db.query<{ id: string }>(
      `select id from public.document
       where account_id = $1 and case when purpose = 'context' then $2::boolean else $3::boolean end`,
      [accountId, chats, knowledge],
    );
    for (const { id } of rows) {
      out.push(
        `${STORAGE_PREFIX.documents}${accountId}/${id}`,
        `${STORAGE_PREFIX.docText}${accountId}/${id}`,
      );
    }
  }
  return out;
}

/**
 * Jobs of removed categories that are queued or running are cancelled (a running one may still be working: its
 * lock, read before, decides when storage is swept, SEC-002; it cannot be claimed again). Finished rows stay (ids
 * only, kept 30 days), so a dedupe key is not freed and nothing is queued twice.
 */
async function cancelJobs(
  db: Db,
  accountId: string,
  ticked: ReadonlySet<DeleteCategory>,
  now: Date,
): Promise<void> {
  const always: string[] = [];
  const refs: { kind: string; ref: JobRef }[] = [];
  for (const [kind, rule] of Object.entries(JOB_CANCEL_RULES)) {
    if (rule === 'never') continue;
    if (rule === 'any') {
      always.push(kind);
      continue;
    }
    const hits = Object.entries(rule).filter(([c]) => ticked.has(c as DeleteCategory));
    if (hits.some(([, r]) => r === true)) always.push(kind);
    else for (const [, r] of hits) if (r !== true && r) refs.push({ kind, ref: r });
  }
  const matches = (ref: JobRef) =>
    'deliveryAbout' in ref
      ? `exists (select 1 from public.notification_delivery nd join public.notification n
           on n.id = nd.notification_id and n.account_id = nd.account_id
           where nd.account_id = j.account_id and nd.id::text = j.payload ->> 'deliveryId'
             and n.source_type in (${ref.deliveryAbout.map((t) => `'${t}'`).join(', ')}))`
      : `not exists (select 1 from ${ref.table} t where t.account_id = j.account_id and t.id::text = j.payload ->> '${ref.key}')`;
  const conditions = [
    ...(always.length > 0 ? [`j.kind = any($2::text[])`] : []),
    ...refs.map((r) => `(j.kind = '${r.kind}' and ${matches(r.ref)})`),
  ];
  if (conditions.length === 0) return;
  const match = `j.account_id = $1 and j.kind <> 'privacy.delete_everything' and (${conditions.join(' or ')})`;
  await db.query(
    `update ops.job j set status = 'cancelled', last_error_code = 'DELETE_EVERYTHING', lock_token = null, updated_at = $3
     where ${match} and j.status in ('queued', 'running')`,
    [accountId, always, now],
  );
}
