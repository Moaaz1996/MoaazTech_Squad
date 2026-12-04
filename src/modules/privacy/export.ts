import { strToU8, zipSync, type Zippable } from 'fflate';

import type { Db } from '@/lib/db/types';
import type { ObjectStore } from '@/lib/storage/object-store';

/**
 * Data export content (US-055, FR-064, RULE-063, RULE-050): a ZIP of JSON files, one per area, plus the
 * original documents, their extracted text, meeting transcripts and the meeting audio still kept. Keys and
 * channel credentials are never included: secret tables are excluded and the columns that point at secrets or
 * identify the Telegram chat are removed. Every table with an `account_id` is either in a section or listed in
 * EXPORT_EXCLUDED with its reason (checked by the integration test).
 */
interface Part {
  table: string;
  /** Columns removed besides `account_id` and the search vectors. */
  omit?: string[];
}

export const EXPORT_SECTIONS: Record<string, Part[]> = {
  'account.json': [{ table: 'public.app_user' }],
  'settings.json': [
    { table: 'public.owner_settings' },
    { table: 'public.notification_preference' },
    { table: 'public.data_transfer_ack' },
    // RULE-050: no key, not even its last 4 characters.
    { table: 'public.ai_connection', omit: ['secret_id', 'key_last4'] },
    // RULE-063: no channel credentials (the encrypted chat id) and no Telegram user id.
    { table: 'public.channel_link', omit: ['external_user_id', 'chat_secret_id'] },
  ],
  'agents.json': [
    { table: 'public.agent' },
    { table: 'public.agent_alias' },
    { table: 'public.agent_instruction_version' },
  ],
  'threads.json': [
    { table: 'public.thread' },
    { table: 'public.message' },
    { table: 'public.message_citation' },
    { table: 'public.message_document' },
    { table: 'public.answer_rating' },
  ],
  'knowledge.json': [
    { table: 'public.kb_item' },
    { table: 'public.kb_item_agent' },
    { table: 'public.proposal' },
  ],
  'documents.json': [
    { table: 'public.document', omit: ['storage_key', 'text_key'] },
    { table: 'public.document_agent' },
  ],
  'notes.json': [{ table: 'public.note' }],
  'tasks.json': [{ table: 'public.task' }],
  'reminders.json': [{ table: 'public.reminder' }],
  'meetings.json': [
    { table: 'public.meeting', omit: ['upload_key', 'transcript_key'] },
    { table: 'public.meeting_chunk', omit: ['storage_key'] },
    { table: 'public.mom' },
  ],
  'reports.json': [{ table: 'public.daily_report' }],
  'tracking.json': [
    { table: 'public.scheduled_task' },
    { table: 'public.task_run' },
    { table: 'public.reported_item' },
  ],
  'notifications.json': [{ table: 'public.notification' }, { table: 'public.notification_delivery' }],
  'usage.json': [
    { table: 'public.ai_usage' },
    { table: 'public.budget_alert' },
    { table: 'ops.model_price' },
    { table: 'ops.web_search_usage' },
  ],
  'activity-log.json': [{ table: 'public.activity_log' }],
  'privacy.json': [
    { table: 'public.export_job', omit: ['storage_key'] },
    { table: 'public.deletion_request' },
  ],
};

/** Tables with an `account_id` that are not exported, and why. */
export const EXPORT_EXCLUDED: Record<string, string> = {
  'secure.secret': 'Encrypted API keys and channel credentials (RULE-050, RULE-063).',
  'public.link_code': 'One-time Telegram link codes (hashes only, valid 10 minutes).',
  'public.chat_turn': 'Processing state of a chat turn; the messages are exported.',
  'public.document_chunk': 'Search index of the extracted text; the text itself is exported as a file.',
  'ops.auth_challenge': 'Sign-in challenges (minutes long).',
  'ops.channel_action': 'Pending Telegram button confirmations (one hour).',
  'ops.channel_inbound': 'Telegram messages waiting to be processed (they are saved in a thread).',
  'ops.idempotency_key': 'Stored API responses for retries (24 hours).',
  'ops.job': 'Background job queue.',
  'ops.model_list_cache': 'Cached model lists of the providers.',
  'ops.oauth_pkce_state': 'OpenRouter sign-in state (minutes long).',
  'ops.user_session': 'Sign-in sessions (security tokens, hashed).',
};

const ALWAYS_OMIT = ['account_id', 'tsv', 'title_tsv'];

export interface ExportFiles {
  zip: Uint8Array;
  counts: Record<string, number>;
  files: number;
  missingFiles: number;
}

function safeName(name: string): string {
  const cleaned = Array.from(name, (ch) => (ch.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(ch) ? '_' : ch))
    .join('')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 150) : 'file';
}

async function rows(db: Db, accountId: string, part: Part): Promise<unknown[]> {
  const result = await db.query<{ row: unknown }>(
    `select to_jsonb(t) - $2::text[] as row from ${part.table} t where t.account_id = $1`,
    [accountId, [...ALWAYS_OMIT, ...(part.omit ?? [])]],
  );
  return result.map((r) => r.row);
}

const STORED = { level: 0 } as const; // documents and audio are already compressed or small

/**
 * TD-046: the ZIP is built in the job's memory, so its content is capped at 512 MB (peak memory about twice that,
 * well inside a 2 GB function). Above it the export fails at once with `EXPORT_TOO_LARGE` and an alert that says
 * so; streaming the ZIP to storage by parts (multipart upload) is the follow-up if real data comes near it.
 */
export const EXPORT_MAX_BYTES = 512 * 1024 * 1024;

export class ExportTooLargeError extends Error {
  constructor() {
    super('EXPORT_TOO_LARGE');
    this.name = 'ExportTooLargeError';
  }
}

/** Builds the export ZIP in memory, refusing more than `maxBytes` of content (TD-046). */
export async function buildExport(
  db: Db,
  store: ObjectStore | null,
  accountId: string,
  meta: { createdAt: Date; timeZone: string },
  maxBytes: number = EXPORT_MAX_BYTES,
): Promise<ExportFiles> {
  const entries: Zippable = {};
  const counts: Record<string, number> = {};
  let total = 0;
  const count = (bytes: Uint8Array): Uint8Array => {
    total += bytes.byteLength;
    if (total > maxBytes) throw new ExportTooLargeError();
    return bytes;
  };
  for (const [file, parts] of Object.entries(EXPORT_SECTIONS)) {
    const section: Record<string, unknown[]> = {};
    for (const part of parts) {
      const list = await rows(db, accountId, part);
      const name = part.table.split('.')[1] as string;
      section[name] = list;
      counts[name] = list.length;
    }
    entries[file] = count(strToU8(JSON.stringify(section, null, 2)));
  }

  let files = 0;
  let missingFiles = 0;
  const add = async (key: string | null, path: string) => {
    if (!key || !store) return;
    const bytes = await store.get(key);
    if (!bytes) {
      missingFiles += 1;
      return;
    }
    entries[path] = [count(bytes), STORED];
    files += 1;
  };
  const documents = await db.query<{
    id: string;
    filename: string;
    storage_key: string;
    text_key: string | null;
  }>(
    `select id, filename, storage_key, text_key from public.document where account_id = $1 and status <> 'awaiting_upload'`,
    [accountId],
  );
  for (const d of documents) {
    await add(d.storage_key, `files/documents/${d.id}/${safeName(d.filename)}`);
    await add(d.text_key, `files/documents/${d.id}/extracted-text.txt`);
  }
  const meetings = await db.query<{ id: string; upload_key: string | null; transcript_key: string | null }>(
    `select id, upload_key, transcript_key from public.meeting where account_id = $1`,
    [accountId],
  );
  for (const m of meetings) {
    await add(m.transcript_key, `files/meetings/${m.id}/transcript.txt`);
    await add(
      m.upload_key,
      `files/meetings/${m.id}/audio/${safeName(m.upload_key?.split('/').pop() ?? 'original')}`,
    );
  }
  const chunks = await db.query<{ meeting_id: string; seq: number; storage_key: string }>(
    `select meeting_id, seq, storage_key from public.meeting_chunk
     where account_id = $1 and storage_key is not null order by meeting_id, seq`,
    [accountId],
  );
  for (const c of chunks) {
    await add(
      c.storage_key,
      `files/meetings/${c.meeting_id}/audio/${safeName(c.storage_key.split('/').pop() ?? String(c.seq))}`,
    );
  }

  entries['manifest.json'] = strToU8(
    JSON.stringify(
      {
        format: 'moaaztech-squad-export',
        version: 1,
        createdAt: meta.createdAt.toISOString(),
        timeZone: meta.timeZone,
        sections: Object.keys(EXPORT_SECTIONS),
        counts,
        files,
        missingFiles,
        notIncluded: [
          'API keys and channel credentials (RULE-050, RULE-063)',
          ...new Set(Object.values(EXPORT_EXCLUDED).filter((reason) => !reason.startsWith('Encrypted'))),
        ],
      },
      null,
      2,
    ),
  );
  return { zip: zipSync(entries, { level: 6 }), counts, files, missingFiles };
}
