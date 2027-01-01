import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { randomUUID } from 'node:crypto';

import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';

import { ALWAYS_CLEARED, CLEARED_BY_JOB_KIND, PURGE_ORDER } from '@/modules/privacy';

import { fakeKey } from '../../support/fake-keys';
import { addRestrictedAgent, removeRestrictedAgents } from '../../support/catalogue';
import type { TestApp } from './app';
import { agentId, connectAi } from './slice7';

/** Helpers for the slice 9 tests (export, delete everything, usage dashboard). */

const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);

/** The plain API key and Telegram chat id stored encrypted by `seedEveryArea` (TC-170 searches the export). */
// Built from parts so secret scanners don't mistake this fake test value for a real key.
export const KNOWN_KEY = fakeKey('SECRETKEY', 'a9F2');
export const KNOWN_CHAT_ID = '987654321777';
export const KNOWN_APP_KEY = 'refresh-known-app-key';
export const KNOWN_TELEGRAM_USER = '5551234567';

/** Every table with an `account_id` column (public, ops, secure), read from the catalogue. */
export async function accountTables(app: TestApp): Promise<string[]> {
  const rows = await app.db.query<{ t: string }>(
    `select table_schema || '.' || table_name as t from information_schema.columns
     where column_name = 'account_id' and table_schema in ('public', 'ops', 'secure')
       and table_name in (select table_name from information_schema.tables where table_type = 'BASE TABLE')
     order by 1`,
  );
  return rows.map((r) => r.t);
}

/** Every method and route of the API as the source has them: `GET`, `/notes/[noteId]`, and the file. */
export function routesOf(): { method: string; route: string; file: string }[] {
  const dir = path.resolve(import.meta.dirname, '../../../src/app/api/v1');
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => path.basename(file) === 'route.ts')
    .flatMap((relative) => {
      const file = path.join(dir, relative);
      const source = readFileSync(file, 'utf8');
      return [...source.matchAll(/export const (GET|POST|PUT|PATCH|DELETE)\b/gu)].map((m) => ({
        method: m[1]!,
        route: `/${path.dirname(relative)}`,
        file,
      }));
    });
}

export async function countRows(
  app: TestApp,
  table: string,
  accountId = app.owner.accountId,
): Promise<number> {
  // C1: the person is not account data; it belongs to the account through its membership.
  const where =
    table === 'public.app_user'
      ? `id in (select user_id from public.membership where account_id = $1)`
      : `account_id = $1`;
  const [row] = await app.db.query<{ n: string | number }>(
    `select count(*) as n from ${table} where ${where}`,
    [accountId],
  );
  return Number(row?.n ?? 0);
}

/**
 * Writes at least one row of the owner's into every table with an `account_id`, and stored objects under every
 * storage prefix (documents, extracted text, meeting audio and transcripts, an export). TC-169 / TC-172:
 * "data in all areas".
 */
/** Removes what a previous test seeded (the built-in agents, settings and sessions stay). */
export async function clearAccount(app: TestApp): Promise<void> {
  await app.db.transaction(async (tx) => {
    await tx.query(`update public.owner_settings set light_model_connection_id = null`);
    // Every account table except the owner, the sessions and the defaults (the lists of account-data.ts).
    const tables = [
      ...CLEARED_BY_JOB_KIND,
      ...ALWAYS_CLEARED,
      ...PURGE_ORDER,
      'ops.auth_email_code',
      'ops.auth_challenge',
      'public.deletion_request',
    ];
    for (const table of tables) {
      if (KEEP_WHEN_CLEARING.includes(table)) continue;
      await tx.query(`delete from ${table}`);
    }
    await tx.query(`delete from public.agent where not is_builtin`);
    await tx.query(`delete from public.invitation`);
    await tx.query(`delete from public.app_user where email = 'admin@example.com'`); // the offer goes with it
  });
  app.store.reset();
}

const KEEP_WHEN_CLEARING: string[] = [
  'public.agent_alias',
  'public.agent_instruction_version',
  'public.agent',
  'public.owner_settings',
  'public.notification_preference',
];

export async function seedEveryArea(app: TestApp): Promise<void> {
  await clearAccount(app);
  const a = app.owner.accountId;
  const db = app.db;
  const now = app.clock.now();
  const store = app.store;
  const connId = await connectAi(app);
  const legal = await agentId(app, 'legal');
  await db.query(
    `insert into ops.error_event (occurred_at, account_id, action, error_code, reference)
     values ($2, $1, 'agent.reply', 'AI_BUSY', 'SEED-0001')`,
    [a, now],
  );
  // The texts from before the catalogue, which nothing reads any more (TD-083).
  await db.query(
    `insert into public.agent_instruction_version (account_id, agent_id, version_no, text) values ($1, $2, 1, 'Old text.')
     on conflict do nothing`,
    [a, legal],
  );

  // CR-032 (RULE-165): what an agent remembers about the owner.
  await db.query(
    `insert into public.agent_memory (account_id, owner_user_id, agent_id, kind, content, content_hash, seen_at)
     values ($1, $4, $2, 'fact', 'The company has 12 employees.', repeat('a', 64), $3)`,
    [a, legal, now, app.owner.userId],
  );

  // CR-011 FR-100: a chosen appearance, exported and reset to `auto` by "delete everything".
  await db.query(`update public.owner_settings set ui_theme = 'dark' where account_id = $1`, [a]);
  // CR-020 C2b: the owner's own preferences, an invitation and an offer of the ownership (another person's login).
  await db.query(
    `insert into public.member_settings (account_id, user_id, ui_theme) values ($1, $2, 'dark')
     on conflict (account_id, user_id) do update set ui_theme = 'dark'`,
    [a, app.owner.userId],
  );
  await db.query(
    `insert into public.invitation (account_id, email_norm, role, token_hash, invited_by, created_at, expires_at)
     values ($1, 'invited@example.com', 'member', $2, $3, $4::timestamptz, $4::timestamptz + interval '72 hours')`,
    [a, 'a'.repeat(64), app.owner.userId, now],
  );
  // CR-021: a place of a team; nobody works on it.
  await db.query(
    `with place as (
       insert into public.account_place (account_id) values ($1) returning id)
     insert into public.account_place_usage (place_id, account_id, period_start, tokens)
     select place.id, $1, date_trunc('month', $2::timestamptz)::date, 10 from place`,
    [a, now],
  );
  // CR-020 C8: the count of web searches and one of them.
  await db.query(
    `insert into public.account_search_usage (account_id, period_start, platform_used)
     values ($1, date_trunc('month', $2::timestamptz)::date, 1) on conflict do nothing`,
    [a, now],
  );
  await db.query(
    `insert into public.account_addon (id, account_id, subscription_id, kind, quantity, remaining, price_amount_minor,
                                       price_currency, granted_by, expires_at, reason)
     select gen_random_uuid(), s.account_id, s.id, 'searches', 5, 5, 0, 'SAR', gen_random_uuid(), now() + interval '1 day', 'Test'
     from public.account_subscription s where s.account_id = $1 limit 1`,
    [a],
  );
  await db.query(
    `insert into ops.search_reservation (account_id, period_start, created_at)
     values ($1, date_trunc('month', $2::timestamptz)::date, $2::timestamptz)`,
    [a, now],
  );
  // CR-026: an agent for chosen members.
  await db.query(
    `insert into public.agent_member (account_id, agent_id, user_id)
     select $1, id, $2 from public.agent where account_id = $1 and slug = 'finance' on conflict do nothing`,
    [a, app.owner.userId],
  );
  await db.query(
    `with other as (
       insert into public.app_user (id, email) values (gen_random_uuid(), 'admin@example.com') returning id)
     insert into public.ownership_transfer (account_id, from_user_id, to_user_id, created_at, expires_at)
     select $1, $2, other.id, $3::timestamptz, $3::timestamptz + interval '168 hours' from other`,
    [a, app.owner.userId, now],
  );
  // CR-012 (RULE-081, FR-103): the owner's display name and a chosen agent colour.
  await db.query(`update public.app_user set display_name = 'Moaaz' where id = $1`, [app.owner.userId]);
  await db.query(`update public.agent set colour = 'lime' where account_id = $1 and slug = 'finance'`, [a]);

  // Keys: replace the connection's secret by the known key; a speech connection; a Telegram link with its chat id.
  const keySecret = await storeSecret(db, keyring, a, KNOWN_KEY);
  await db.query(`update public.ai_connection set secret_id = $2 where id = $1`, [connId, keySecret]);
  const chatSecret = await storeSecret(db, keyring, a, KNOWN_CHAT_ID);
  const [link] = await db.query<{ id: string }>(
    `insert into public.channel_link (account_id, channel, external_user_id, chat_secret_id, display_name, status)
     values ($1, 'telegram', $2, $3, 'Moaaz', 'active') returning id`,
    [a, KNOWN_TELEGRAM_USER, chatSecret],
  );
  await db.query(`insert into ops.channel_inbound (account_id, link_id, kind) values ($1, $2, 'message')`, [
    a,
    link!.id,
  ]);
  await db.query(
    `insert into ops.channel_action (account_id, link_id, kind, payload, expires_at, created_at)
     values ($1, $2, 'reminder', '{}'::jsonb, $3, $4)`,
    [a, link!.id, new Date(now.getTime() + 3600_000), now],
  );
  await db.query(
    `insert into public.link_code (account_id, channel, code_hash, expires_at, created_at)
     values ($1, 'telegram', $2, $3, $4)`,
    [a, randomUUID(), new Date(now.getTime() + 600_000), now],
  );
  await db.query(
    `insert into ops.model_price (account_id, connection_id, model_id, input_micros_per_mtok, output_micros_per_mtok)
     values ($1, $2, 'main-1', 3000000, 15000000)`,
    [a, connId],
  );
  await db.query(
    `insert into ops.web_search_usage (account_id, usage_month, provider, lookups) values ($1, '2026-11-01', 'tavily', 3)`,
    [a],
  );
  await db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, 'openai', 2)
     on conflict do nothing`,
    [a],
  );

  // An agent for this account only (a custom agent from before the catalogue).
  await removeRestrictedAgents(db);
  await addRestrictedAgent(db, a, {
    slug: 'marketing-x',
    nameEn: 'Marketing X',
    nameAr: 'تسويق إكس',
    aliases: ['mkx'],
    instructions: 'Be brief.',
  });

  // Conversation with a turn, a reply, a citation, an attached document, a rating.
  const threadId = randomUUID();
  await db.query(
    `insert into public.thread (id, account_id, title, last_message_at, created_at, updated_at)
     values ($1, $2, 'Contract questions', $3, $3, $3)`,
    [threadId, a, now],
  );
  const [owned] = await db.query<{ id: string }>(
    `insert into public.message (account_id, thread_id, author_type, content) values ($1, $2, 'owner', 'Is clause 4 ok?')
     returning id`,
    [a, threadId],
  );
  await db.query(
    `insert into public.chat_turn (account_id, thread_id, addressees, owner_message_id, status)
     values ($1, $2, array[$3::uuid], $4, 'completed')`,
    [a, threadId, legal, owned!.id],
  );
  const [reply] = await db.query<{ id: string }>(
    `insert into public.message (account_id, thread_id, author_type, agent_id, content)
     values ($1, $2, 'agent', $3, 'Clause 4 is fine.') returning id`,
    [a, threadId, legal],
  );
  await db.query(
    `insert into public.answer_rating (message_id, account_id, rating) values ($1, $2, 'good')`,
    [reply!.id, a],
  );

  // Documents with the original file and the extracted text in storage.
  const docId = randomUUID();
  const docKey = `documents/${a}/${docId}`;
  const textKey = `doc-text/${a}/${docId}.txt`;
  await store.put(docKey, 'PDF-BYTES-OF-THE-CONTRACT', 'application/pdf');
  await store.put(textKey, 'Extracted contract text', 'text/plain');
  await db.query(
    `insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, text_key, status, thread_id)
     values ($1, $2, $3, 'contract.pdf', 'application/pdf', 25, $4, $5, 'ready', $6)`,
    [docId, a, 'a'.repeat(64), docKey, textKey, threadId],
  );
  await db.query(
    `insert into public.document_chunk (account_id, document_id, chunk_no, content) values ($1, $2, 0, 'Extracted')`,
    [a, docId],
  );
  await db.query(
    `insert into public.document_source (document_id, account_id, owner_user_id, provider, external_account, file_id)
     values ($1, $2, $3, 'microsoft', 'person-2', 'file-1')`,
    [docId, a, app.owner.userId],
  );
  // CR-035: a connected calendar with an open card under the last answer.
  const appSecret = await storeSecret(db, keyring, a, KNOWN_APP_KEY);
  await db.query(
    `with c as (
       insert into public.app_connection (account_id, owner_user_id, provider, external_id, address, parts, secret_id, consent_version, consent_at)
       values ($1, $2, 'google', 'person-1', 'calendar@example.test', '{calendar}', $3, 'v1', now()) returning id)
     insert into public.app_action (account_id, owner_user_id, connection_id, message_id, kind, payload, expires_at)
     select $1, $2, c.id, m.id, 'event_create', '{"event":{"title":"Call with Sara"},"scope":"one"}', now() + interval '1 day'
     from c, (select id from public.message where account_id = $1 order by created_at desc limit 1) m`,
    [a, app.owner.userId, appSecret],
  );
  await db.query(
    `insert into public.app_recipient (account_id, owner_user_id, address_hash) values ($1, $2, repeat('a', 64))`,
    [a, app.owner.userId],
  );
  await db.query(
    `insert into public.message_document (account_id, message_id, document_id) values ($1, $2, $3)`,
    [a, owned!.id, docId],
  );
  await db.query(
    `insert into public.message_citation (account_id, message_id, kind, document_id) values ($1, $2, 'document', $3)`,
    [a, reply!.id, docId],
  );

  // CR-009 (RULE-076): a knowledge file only Legal may use.
  const fileId = randomUUID();
  await store.put(`documents/${a}/${fileId}`, 'PDF-BYTES-OF-THE-POLICY', 'application/pdf');
  await db.transaction(async (tx) => {
    await tx.query(
      `insert into public.document (id, account_id, sha256, filename, mime_type, size_bytes, storage_key, status,
         purpose, access_scope)
       values ($1, $2, $3, 'policy.pdf', 'application/pdf', 25, $4, 'ready', 'knowledge', 'agents')`,
      [fileId, a, 'b'.repeat(64), `documents/${a}/${fileId}`],
    );
    await tx.query(
      `insert into public.document_agent (account_id, document_id, agent_id) values ($1, $2, $3)`,
      [a, fileId, legal],
    );
  });

  // Knowledge: an item for Legal and a decided proposal.
  const kbId = randomUUID();
  await db.transaction(async (tx) => {
    await tx.query(`select set_config('msq.kb_owner_action', 'on', true)`);
    await tx.query(
      `insert into public.kb_item (id, account_id, title, body, scope, source_type, content_hash)
       values ($1, $2, 'Payment terms', 'Invoices are paid in 30 days.', 'agents', 'manual', $3)`,
      [kbId, a, 'b'.repeat(64)],
    );
    await tx.query(
      `insert into public.kb_item_agent (account_id, kb_item_id, agent_id) values ($1, $2, $3)`,
      [a, kbId, legal],
    );
  });
  // CR-026: with whom an item and a file are shared.
  await db.query(`insert into public.kb_item_member (account_id, kb_item_id, user_id) values ($1, $2, $3)`, [
    a,
    kbId,
    app.owner.userId,
  ]);
  await db.query(
    `insert into public.document_member (account_id, document_id, user_id)
     select $1, id, $2 from public.document where account_id = $1 and purpose = 'knowledge' limit 1`,
    [a, app.owner.userId],
  );
  await db.query(
    `insert into public.proposal (account_id, kind, origin, text, scope, status, decided_at, resulting_kb_item_id)
     values ($1, 'kb_item', 'correction', 'Invoices are paid in 30 days.', 'shared', 'accepted', $2, $3)`,
    [a, now, kbId],
  );

  // Coordinator: a note, a task, a reminder; tracking with a run and a reported item; a daily report.
  await db.query(`insert into public.note (account_id, body) values ($1, 'Call the bank about the loan')`, [
    a,
  ]);
  await db.query(
    `insert into public.task (account_id, title, assignee, due_at) values ($1, 'Send the proposal', 'Sara', $2)`,
    [a, new Date(now.getTime() + 86_400_000)],
  );
  await db.query(
    `insert into public.calendar_link (account_id, owner_user_id, connection_id, task_id, event_id, state, changed_at)
     select t.account_id, t.owner_user_id, c.id, t.id, 'event-1', 'ok', now()
     from public.task t join public.app_connection c using (account_id, owner_user_id) where t.account_id = $1 limit 1`,
    [a],
  );
  await db.query(
    `insert into public.reminder (account_id, text, due_at, time_zone) values ($1, 'Pay the rent', $2, 'Asia/Riyadh')`,
    [a, new Date(now.getTime() + 300_000)],
  );
  const [task] = await db.query<{ id: string }>(
    `insert into public.scheduled_task (account_id, agent_id, topic, frequency, local_time, next_run_at)
     values ($1, $2, 'SAMA circulars', 'daily', '08:00', $3) returning id`,
    [a, legal, new Date(now.getTime() + 3600_000)],
  );
  await db.query(
    `insert into public.task_run (account_id, scheduled_task_id, local_date, scheduled_for) values ($1, $2, '2026-11-20', $3)`,
    [a, task!.id, now],
  );
  await db.query(
    `insert into public.reported_item (account_id, scheduled_task_id, item_key) values ($1, $2, 'k1')`,
    [a, task!.id],
  );
  await db.query(
    `insert into public.daily_report (account_id, report_date, kind, covers_from, covers_to, content, language)
     values ($1, '2026-11-20', 'on_demand', $2, $2, 'Report text', 'en')`,
    [a, now],
  );

  // Meeting with a kept audio chunk, a transcript and minutes.
  const meetingId = randomUUID();
  const chunkKey = `meeting-audio/${a}/${meetingId}/00.wav`;
  const transcriptKey = `meeting-text/${a}/${meetingId}.txt`;
  await store.put(chunkKey, 'RIFF-AUDIO', 'audio/wav');
  await store.put(transcriptKey, 'We agreed to send the proposal.', 'text/plain');
  await db.query(
    `insert into public.meeting (id, account_id, title, source, consent_confirmed_at, status, transcript_key)
     values ($1, $2, 'Weekly sync', 'recorded', $3, 'ready', $4)`,
    [meetingId, a, now, transcriptKey],
  );
  await db.query(
    `insert into public.meeting_chunk (account_id, meeting_id, seq, storage_key, status) values ($1, $2, 0, $3, 'transcribed')`,
    [a, meetingId, chunkKey],
  );
  await db.query(`insert into public.mom (meeting_id, account_id, language) values ($1, $2, 'en')`, [
    meetingId,
    a,
  ]);

  // Notifications, usage, alerts, history.
  const [notification] = await db.query<{ id: string }>(
    `insert into public.notification (account_id, type, title) values ($1, 'system_alert', 'Hello') returning id`,
    [a],
  );
  await db.query(
    `insert into public.notification_delivery (account_id, notification_id, channel, status) values ($1, $2, 'in_app', 'sent')`,
    [a, notification!.id],
  );
  await db.query(
    `insert into public.ai_usage (account_id, agent_id, connection_id, job_kind, model_id, tokens_in, tokens_out,
       cost_micros_usd, usage_month)
     values ($1, $2, $3, 'chat_reply', 'main-1', 100, 50, 1050, '2026-11-01')`,
    [a, legal, connId],
  );
  await db.query(
    `insert into public.budget_alert (account_id, usage_month, threshold) values ($1, '2026-11-01', 80)`,
    [a],
  );
  await db.query(`insert into public.activity_log (account_id, event) values ($1, 'key_added')`, [a]);
  const exportKey = `exports/${a}/${randomUUID()}.zip`;
  await store.put(exportKey, 'PK-OLD-EXPORT', 'application/zip');
  await db.query(
    `insert into public.export_job (account_id, status, storage_key, ready_at) values ($1, 'ready', $2, $3)`,
    [a, exportKey, now],
  );
  await db.query(
    `insert into public.deletion_request (account_id, requested_at, completed_at, categories) values ($1, $2, $2, $3)`,
    [a, new Date(now.getTime() - 86_400_000), ['chats', 'reminders']],
  );

  // Operational rows.
  await db.query(
    `insert into ops.idempotency_key (account_id, key, request_hash, status, expires_at) values ($1, $2, 'h', 'completed', $3)`,
    [a, randomUUID(), new Date(now.getTime() + 3600_000)],
  );
  await db.query(
    `insert into ops.job (account_id, kind, payload, run_at, status) values ($1, 'reminder.fire', '{}'::jsonb, $2, 'queued')`,
    [a, new Date(now.getTime() + 300_000)],
  );
  const [session] = await db.query<{ id: string }>(
    `insert into ops.user_session (account_id, user_id) values ($1, $2) returning id`,
    [a, app.owner.userId],
  );
  await db.query(
    `insert into ops.oauth_pkce_state (state_hash, account_id, session_id, verifier_ciphertext, expires_at)
     values ($1, $2, $3, '\\x00'::bytea, $4)`,
    [randomUUID(), a, session!.id, new Date(now.getTime() + 600_000)],
  );
  await db.query(
    `insert into ops.auth_challenge (token_hash, account_id, user_id, provider_session, expires_at)
     values ($1, $2, $3, '\\x00'::bytea, $4)`,
    [randomUUID(), a, app.owner.userId, new Date(now.getTime() + 600_000)],
  );
  await db.query(
    `insert into ops.auth_email_code (account_id, user_id, purpose, session_id, code_hash, created_at, expires_at)
     values ($1, $2, 'reauthenticate', $3, $4, $5, $6)`,
    [a, app.owner.userId, session!.id, 'a'.repeat(64), now, new Date(now.getTime() + 600_000)],
  );
}
