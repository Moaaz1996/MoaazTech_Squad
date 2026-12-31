import { strToU8, zipSync, type Zippable } from 'fflate';

import type { Db } from '@/lib/db/types';
import { isMine } from '@/lib/knowledge-sharing';
import type { ObjectStore } from '@/lib/storage/object-store';

import {
  cleanName,
  firstLine,
  localDate,
  localDateTime,
  microsToUsd,
  readmeHtml,
  TEXT,
  toCsv,
  uniqueName,
  type ExportLanguage,
  type ReadmeGroup,
} from './export-readable';
import { renderPdf, type PdfBlock, type PdfDocument, type PdfRenderer } from './export-pdf';

/**
 * Data export content (US-055, FR-064, RULE-063, RULE-050): a ZIP of JSON files, one per area, plus the
 * original documents, their extracted text, meeting transcripts and the meeting audio still kept. CR-016 (ENH-004,
 * RULE-087) adds readable copies under `readable/` (a PDF per note, meeting minutes, daily report and chat; CSV for
 * reminders, Coordinator tasks and usage) and a `README.html` index; the JSON files are unchanged. Keys and
 * channel credentials are never included: secret tables are excluded and the columns that point at secrets or
 * identify the Telegram chat are removed. Every table with an `account_id` is either in a section or listed in
 * EXPORT_EXCLUDED with its reason (checked by the integration test).
 */
interface Part {
  table: string;
  /** Columns removed besides `account_id` and the search vectors. */
  omit?: string[];
  /** C1: the person's own row (`id` = the member of the context), for tables that are not account data. */
  self?: boolean;
  /** RULE-158: condition on the rows `t`: a member exports the own knowledge, the owner and admins also what is shared. */
  where?: string;
}

const mine = (t: string) => `((select app.current_member_role()) in ('owner', 'admin') or ${isMine(t)})`;
const parent = (table: string, key: string) =>
  `exists (select 1 from ${table} p where p.id = t.${key} and ${mine('p')})`;

export const EXPORT_SECTIONS: Record<string, Part[]> = {
  // C1 (ADR-027): the person and the memberships of this account (in C1 the owner alone).
  'account.json': [{ table: 'public.app_user', self: true }, { table: 'public.membership' }],
  'settings.json': [
    { table: 'public.owner_settings' },
    { table: 'public.member_settings' },
    { table: 'public.notification_preference' },
    { table: 'public.data_transfer_ack' },
    // RULE-050: no key, not even its last 4 characters.
    { table: 'public.ai_connection', omit: ['secret_id', 'key_last4'] },
    // RULE-063: no channel credentials (the encrypted chat id) and no Telegram user id.
    { table: 'public.channel_link', omit: ['external_user_id', 'chat_secret_id'] },
    // CR-035: which accounts at Microsoft and Google are connected; no key. Calendars are not copied, so there is no more.
    { table: 'public.app_connection', omit: ['external_id', 'secret_id'] },
    { table: 'public.app_recipient', omit: ['address_hash'] },
  ],
  'agents.json': [
    // RULE-114, RULE-085: the settings of the account; the agents themselves belong to the platform.
    { table: 'public.agent', omit: ['catalogue_agent_id', 'paused_by_platform'] },
  ],
  'threads.json': [
    { table: 'public.thread' },
    { table: 'public.message' },
    { table: 'public.message_citation' },
    { table: 'public.message_document' },
    { table: 'public.answer_rating' },
    { table: 'public.app_action' },
  ],
  'knowledge.json': [
    { table: 'public.kb_item', where: mine('t') },
    { table: 'public.kb_item_agent', where: parent('public.kb_item', 'kb_item_id') },
    { table: 'public.proposal' },
  ],
  // CR-032 (RULE-165): only the entries of the person of the export, also for the owner of a team.
  'agent-memory.json': [{ table: 'public.agent_memory', omit: ['content_hash'], where: isMine('t') }],
  'documents.json': [
    { table: 'public.document', omit: ['storage_key', 'text_key'], where: mine('t') },
    { table: 'public.document_agent', where: parent('public.document', 'document_id') },
    // CR-035: from which provider a copy came
    { table: 'public.document_source', omit: ['external_account', 'file_id'] },
  ],
  'notes.json': [{ table: 'public.note' }],
  'tasks.json': [{ table: 'public.task' }],
  'reminders.json': [{ table: 'public.reminder' }],
  'meetings.json': [
    { table: 'public.meeting', omit: ['upload_key', 'transcript_key'] },
    { table: 'public.meeting_chunk', omit: ['storage_key', 'video_key'] },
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
    // SEC-050: the storage prefixes of a deletion are internal storage layout, like the storage keys above.
    { table: 'public.deletion_request', omit: ['sweep_prefixes'] },
  ],
};

/** Tables with an `account_id` that are not exported, and why. */
export const EXPORT_EXCLUDED: Record<string, string> = {
  'secure.secret': 'Encrypted API keys and channel credentials (RULE-050, RULE-063).',
  'public.account_limit': 'Plan limits set by the platform (C1, ADR-040); not data the owner entered.',
  'public.account_subscription':
    'The trial or plan set by the platform (C3, ADR-040); not data the owner entered.',
  'public.account_place':
    'Places of the organization with their limits (CR-026); the members page shows them, as numbers.',
  'public.agent_member':
    'Which members may use an agent (CR-026); its page shows them to the owner and the admins.',
  'public.kb_item_member':
    'With whom an item is shared (CR-026); the Knowledge page shows it to the person who shares it.',
  'public.document_member':
    'With whom a file is shared (CR-026); the Knowledge page shows it to the person who shares it.',
  'public.account_place_usage': 'Counts of the month for each place (CR-021); no content.',
  'public.account_addon':
    'Extra searches and tasks of the plan period, given by the platform (RULE-135); no content.',
  'public.account_search_usage': 'The number of web searches of the month (RULE-131); no content.',
  'ops.search_reservation': 'One row for each web search, without the query (90 days).',
  'public.invitation':
    'Invitations hold the addresses of other people; the members page shows the open ones (C2b).',
  'public.ownership_transfer':
    'Offers of the ownership (one week long); the result is the role in the membership (C2b).',
  'public.agent_alias': 'Names of the platform agents, the same for every account (RULE-114).',
  'public.agent_instruction_version':
    'Not used since the agents belong to the platform (RULE-114); instructions are not shown to customers.',
  'public.link_code': 'One-time Telegram link codes (hashes only, valid 10 minutes).',
  'public.chat_turn': 'Processing state of a chat turn; the messages are exported.',
  'public.document_chunk': 'Search index of the extracted text; the text itself is exported as a file.',
  'ops.auth_challenge':
    'Sign-in, password change and reset attempts (minutes long; a pending password save up to 24 hours, encrypted).',
  'ops.auth_email_code': 'E-mailed one-time codes: keyed hashes only, valid 10 minutes (CR-017 RULE-094).',
  'ops.channel_action': 'Pending Telegram button confirmations (one hour).',
  'ops.channel_inbound': 'Telegram messages waiting to be processed (they are saved in a thread).',
  'ops.error_event': 'Error codes for the support staff, without any content (7 days).',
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
  /** Readable copies written (PDF and CSV) and PDFs that could not be built (EC-101). */
  readableFiles: number;
  readableNotAvailable: number;
}

/** CR-016 (RULE-087): `pdf` is the PDF writer (`null`: no PDF copies); tests replace it to force a failure. */
export interface ExportOptions {
  pdf?: PdfRenderer | null;
  /** Asked every few copies: true stops the build (the export was cancelled, RULE-086). */
  isCancelled?: () => Promise<boolean>;
}

/** Thrown when `isCancelled` says so; the job returns without storing anything. */
export class ExportCancelledError extends Error {
  constructor() {
    super('EXPORT_CANCELLED');
    this.name = 'ExportCancelledError';
  }
}

function safeName(name: string): string {
  const cleaned = Array.from(name, (ch) => (ch.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(ch) ? '_' : ch))
    .join('')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 150) : 'file';
}

async function rows(db: Db, accountId: string, part: Part): Promise<unknown[]> {
  const result = await db.query<{ row: unknown }>(
    part.self
      ? `select to_jsonb(t) - $2::text[] as row from ${part.table} t
         where t.id = app.current_user_id() and $1::uuid is not null`
      : `select to_jsonb(t) - $2::text[] as row from ${part.table} t
         where t.account_id = $1${part.where ? ` and ${part.where}` : ''}`,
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
  meta: { createdAt: Date; timeZone: string; language?: ExportLanguage },
  maxBytes: number = EXPORT_MAX_BYTES,
  options: ExportOptions = {},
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
    `select id, filename, storage_key, text_key from public.document t
     where account_id = $1 and status <> 'awaiting_upload' and ${mine('t')}`,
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
  const chunks = await db.query<{
    meeting_id: string;
    seq: number;
    storage_key: string;
    video_key: string | null;
  }>(
    `select meeting_id, seq, storage_key, video_key from public.meeting_chunk
     where account_id = $1 and storage_key is not null order by meeting_id, seq`,
    [accountId],
  );
  for (const c of chunks) {
    await add(
      c.storage_key,
      `files/meetings/${c.meeting_id}/audio/${safeName(c.storage_key.split('/').pop() ?? String(c.seq))}`,
    );
    await add(
      c.video_key,
      `files/meetings/${c.meeting_id}/video/${safeName(c.video_key?.split('/').pop() ?? String(c.seq))}`,
    );
  }

  const readable = await addReadableCopies(db, accountId, meta, entries, count, options);
  entries['README.html'] = count(
    strToU8(
      readmeHtml({
        language: meta.language ?? 'en',
        createdAt: localDateTime(meta.createdAt, meta.timeZone),
        timeZone: meta.timeZone,
        groups: readable.groups,
        jsonFiles: Object.keys(EXPORT_SECTIONS),
      }),
    ),
  );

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
        // CR-016 (RULE-087): the readable copies, and the items whose PDF could not be built (EC-101).
        readableFiles: readable.files.length,
        readable: readable.files,
        readableNotAvailable: readable.notAvailable,
        index: 'README.html',
        notIncluded: [
          'API keys and channel credentials (RULE-050, RULE-063)',
          ...new Set(Object.values(EXPORT_EXCLUDED).filter((reason) => !reason.startsWith('Encrypted'))),
        ],
      },
      null,
      2,
    ),
  );
  return {
    zip: zipSync(entries, { level: 6 }),
    counts,
    files,
    missingFiles,
    readableFiles: readable.files.length,
    readableNotAvailable: readable.notAvailable.length,
  };
}

interface Readable {
  files: string[];
  notAvailable: { kind: string; id: string; title: string }[];
  groups: ReadmeGroup[];
}

const CHECK_CANCEL_EVERY = 25;

const lines = (text: string): PdfBlock[] =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .map((l) => ({ kind: 'text', text: l }));

/**
 * RULE-087 readable copies. Only what the JSON already holds (no keys, RULE-050); items in the Trash stay in the
 * JSON files only. A PDF that cannot be built is skipped and listed as "not available" (EC-101); the size cap and
 * a cancel still stop the whole build (EC-102, RULE-086).
 */
async function addReadableCopies(
  db: Db,
  accountId: string,
  meta: { createdAt: Date; timeZone: string; language?: ExportLanguage },
  entries: Zippable,
  count: (bytes: Uint8Array) => Uint8Array,
  options: ExportOptions,
): Promise<Readable> {
  const lang: ExportLanguage = meta.language ?? 'en';
  const t = TEXT[lang];
  const zone = meta.timeZone;
  const pdf: PdfRenderer | null = options.pdf === undefined ? renderPdf : options.pdf;
  const used = new Set<string>();
  const result: Readable = { files: [], notAvailable: [], groups: [] };
  let sinceCheck = 0;

  const addFile = (path: string, bytes: Uint8Array) => {
    entries[path] = [count(bytes), STORED];
    result.files.push(path);
  };
  /** Builds one PDF; a failure of the writer is not fatal, the cap and a cancel are. */
  const addPdf = async (
    group: ReadmeGroup,
    folder: string,
    kind: string,
    id: string,
    date: string,
    title: string,
    doc: PdfDocument,
  ) => {
    if (!pdf) return;
    sinceCheck += 1;
    if (options.isCancelled && sinceCheck % CHECK_CANCEL_EVERY === 0 && (await options.isCancelled())) {
      throw new ExportCancelledError();
    }
    const path = uniqueName(used, folder, date, title, 'pdf');
    let bytes: Uint8Array;
    try {
      bytes = await pdf(doc);
    } catch {
      result.notAvailable.push({ kind, id, title: path });
      group.notAvailable.push(path);
      return;
    }
    addFile(path, bytes);
    group.files.push(path);
  };
  const group = (title: string): ReadmeGroup => {
    const g: ReadmeGroup = { title, files: [], notAvailable: [] };
    result.groups.push(g);
    return g;
  };

  // Notes: a note has no title, its first line names the file.
  const notesGroup = group(`${t.note} (PDF)`);
  const notes = await db.query<{ id: string; body: string; created_at: Date }>(
    `select id, body, created_at from public.note where account_id = $1 and trashed_at is null
     order by created_at, id`,
    [accountId],
  );
  for (const n of notes) {
    const title = firstLine(n.body, t.note);
    await addPdf(notesGroup, 'readable/notes', 'note', n.id, localDate(n.created_at, zone), title, {
      title,
      language: lang,
      blocks: [
        { kind: 'meta', text: `${t.created}: ${localDateTime(n.created_at, zone)}` },
        ...lines(n.body),
      ],
    });
  }

  // Meeting minutes.
  const minutesGroup = group(`${t.minutes} (PDF)`);
  const minutes = await db.query<{
    id: string;
    title: string | null;
    created_at: Date;
    content: Record<string, unknown>;
    language: ExportLanguage;
    status: string;
  }>(
    `select m.id, m.title, m.created_at, o.content, o.language, o.status
     from public.mom o join public.meeting m on m.id = o.meeting_id and m.account_id = o.account_id
     where o.account_id = $1 and m.trashed_at is null order by m.created_at, m.id`,
    [accountId],
  );
  for (const m of minutes) {
    const mt = TEXT[m.language];
    const c = m.content as {
      title?: string;
      dateTime?: string;
      participants?: string[];
      topics?: string[];
      decisions?: string[];
      actionItems?: { text: string; owner?: string | null; dueDate?: string | null }[];
      openIssues?: string[];
    };
    const title = cleanName(c.title || m.title || mt.meeting) || mt.meeting;
    const list = (heading: string, items: string[] | undefined): PdfBlock[] =>
      items && items.length > 0
        ? [
            { kind: 'heading', text: heading },
            ...items.map((i) => ({ kind: 'text' as const, text: `- ${i}` })),
          ]
        : [];
    const actions = (c.actionItems ?? []).map((a) => {
      const extra = [a.owner, a.dueDate ? `${mt.due} ${a.dueDate}` : null].filter(Boolean).join(', ');
      return extra ? `${a.text} (${extra})` : a.text;
    });
    await addPdf(minutesGroup, 'readable/meetings', 'minutes', m.id, localDate(m.created_at, zone), title, {
      title,
      language: m.language,
      blocks: [
        {
          kind: 'meta',
          text: `${localDateTime(c.dateTime ?? m.created_at, zone)}${m.status === 'draft' ? ` · ${mt.draft}` : ''}`,
        },
        ...list(mt.participants, c.participants),
        ...list(mt.topics, c.topics),
        ...list(mt.decisions, c.decisions),
        ...list(mt.actionItems, actions),
        ...list(mt.openIssues, c.openIssues),
      ],
    });
  }

  // Daily reports.
  const reportsGroup = group(`${t.report} (PDF)`);
  const reports = await db.query<{
    id: string;
    report_date: string | Date;
    content: string;
    language: ExportLanguage;
    covers_from: Date;
    covers_to: Date;
  }>(
    `select id, report_date::text as report_date, content, language, covers_from, covers_to
     from public.daily_report where account_id = $1 order by report_date, created_at, id`,
    [accountId],
  );
  for (const r of reports) {
    const rt = TEXT[r.language];
    await addPdf(
      reportsGroup,
      'readable/reports',
      'report',
      r.id,
      String(r.report_date).slice(0, 10),
      rt.report,
      {
        title: `${rt.report} ${String(r.report_date).slice(0, 10)}`,
        language: r.language,
        blocks: [
          {
            kind: 'meta',
            text: `${rt.covers}: ${localDateTime(r.covers_from, zone)} - ${localDateTime(r.covers_to, zone)}`,
          },
          ...lines(r.content),
        ],
      },
    );
  }

  // Chats: one PDF per conversation, messages in order, the author named.
  const chatsGroup = group(`${t.chat} (PDF)`);
  const threads = await db.query<{ id: string; title: string | null; created_at: Date }>(
    `select id, title, created_at from public.thread where account_id = $1 and trashed_at is null
     order by created_at, id`,
    [accountId],
  );
  for (const th of threads) {
    const messages = await db.query<{
      author_type: 'owner' | 'agent' | 'system';
      name: string | null;
      content: string;
      created_at: Date;
    }>(
      `select m.author_type, case when $3 = 'ar' then a.name_ar else a.name_en end as name, m.content, m.created_at
       from public.message m left join public.agent a on a.id = m.agent_id and a.account_id = m.account_id
       where m.account_id = $1 and m.thread_id = $2 and m.content <> '' order by m.created_at, m.id`,
      [accountId, th.id, lang],
    );
    if (messages.length === 0) continue;
    const title = th.title?.trim() || firstLine(messages[0]?.content ?? '', t.chat);
    const blocks: PdfBlock[] = [];
    for (const msg of messages) {
      const who =
        msg.author_type === 'owner' ? t.you : msg.author_type === 'system' ? t.system : (msg.name ?? t.agent);
      blocks.push({ kind: 'heading', text: `${who} · ${localDateTime(msg.created_at, zone)}` });
      blocks.push(...lines(msg.content));
    }
    await addPdf(chatsGroup, 'readable/chats', 'chat', th.id, localDate(th.created_at, zone), title, {
      title,
      language: lang,
      blocks,
    });
  }

  // CSV tables: reminders, Coordinator tasks (not the tracking tasks, Q-8) and usage.
  const tablesGroup = group(`CSV (${t.reminders}, ${t.tasks}, ${t.usage}, ${t.memory})`);
  const csv = (path: string, text: string) => {
    addFile(path, strToU8(text));
    tablesGroup.files.push(path);
  };
  const memories = await db.query<{ agent: string; content: string; seen_at: Date }>(
    `select case when $2 = 'ar' then g.name_ar else g.name_en end as agent, x.content, x.seen_at
     from public.agent_memory x join public.agent g on g.id = x.agent_id and g.account_id = x.account_id
     where x.account_id = $1 and ${isMine('x')} order by 1, x.seen_at desc, x.id`,
    [accountId, lang],
  );
  csv(
    'readable/agent-memory.csv',
    toCsv(
      [...t.memoryCols],
      memories.map((m) => [m.agent, m.content, localDate(m.seen_at, zone)]),
    ),
  );
  const reminders = await db.query<{
    text: string;
    due_at: Date;
    time_zone: string;
    status: string;
    channels: string[];
    advance_notices: number[];
    created_at: Date;
  }>(
    `select text, due_at, time_zone, status, channels, advance_notices, created_at from public.reminder
     where account_id = $1 order by due_at, id`,
    [accountId],
  );
  csv(
    'readable/reminders.csv',
    toCsv(
      [...t.reminderCols],
      reminders.map((r) => [
        r.text,
        localDateTime(r.due_at, zone),
        r.time_zone,
        r.status,
        r.channels.join(' '),
        r.advance_notices.join(' '),
        localDateTime(r.created_at, zone),
      ]),
    ),
  );
  const tasks = await db.query<{
    title: string;
    assignee: string | null;
    due_at: Date | null;
    priority: string;
    status: string;
    created_at: Date;
  }>(
    `select title, assignee, due_at, priority, status, created_at from public.task
     where account_id = $1 and trashed_at is null order by created_at, id`,
    [accountId],
  );
  csv(
    'readable/tasks.csv',
    toCsv(
      [...t.taskCols],
      tasks.map((k) => [
        k.title,
        k.assignee ?? '',
        localDateTime(k.due_at, zone),
        k.priority,
        k.status,
        localDateTime(k.created_at, zone),
      ]),
    ),
  );
  const usage = await db.query<{
    created_at: Date;
    usage_month: string;
    agent: string | null;
    job_kind: string;
    model_id: string;
    tokens_in: number;
    tokens_out: number;
    cost_micros_usd: string | number;
  }>(
    `select u.created_at, u.usage_month::text as usage_month,
            case when $2 = 'ar' then a.name_ar else a.name_en end as agent,
            u.job_kind, u.model_id, u.tokens_in, u.tokens_out, u.cost_micros_usd
     from public.ai_usage u left join public.agent a on a.id = u.agent_id and a.account_id = u.account_id
     where u.account_id = $1 order by u.created_at, u.id`,
    [accountId, lang],
  );
  csv(
    'readable/usage.csv',
    toCsv(
      [...t.usageCols],
      usage.map((u) => [
        localDateTime(u.created_at, zone),
        String(u.usage_month).slice(0, 7),
        u.agent ?? '',
        u.job_kind,
        u.model_id,
        u.tokens_in,
        u.tokens_out,
        microsToUsd(u.cost_micros_usd),
      ]),
    ),
  );

  // Uploaded files stay as they are; the index lists them too.
  const originals = Object.keys(entries).filter((k) => k.startsWith('files/'));
  result.groups.push({ title: 'files/', files: originals, notAvailable: [] });
  return result;
}
