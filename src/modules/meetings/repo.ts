import { jsonParam, type Db } from '@/lib/db/types';

/** SQL for meetings, their audio chunks and the MoM (every statement is scoped to the account). */
export type MeetingStatus = 'recording' | 'uploading' | 'transcribing' | 'summarising' | 'ready' | 'failed';
export type ChunkStatus = 'uploaded' | 'transcribing' | 'transcribed' | 'failed';
export type PeopleProblem = 'no_model' | 'none_read';
export type FinishReason = 'stopped' | 'limit_reached' | 'upload_complete' | 'interrupted';

export interface MeetingRow {
  id: string;
  account_id: string;
  title: string | null;
  source: 'recorded' | 'uploaded';
  status: MeetingStatus;
  consent_confirmed_at: Date;
  language_hint: 'ar' | 'en' | 'mixed' | 'auto';
  duration_seconds: number | null;
  keep_audio: boolean;
  transcribed_at: Date | null;
  audio_delete_after: Date | null;
  transcript_key: string | null;
  summary: string | null;
  trashed_at: Date | null;
  purge_at: Date | null;
  started_at: Date | null;
  ended_at: Date | null;
  last_chunk_at: Date | null;
  upload_key: string | null;
  upload_mime: string | null;
  upload_size_bytes: string | number | null;
  finish_reason: FinishReason | null;
  failure_code: string | null;
  created_at: Date;
  /** CR-039: names read from the screen of an online meeting, and why there are none. */
  people: string[];
  people_problem: PeopleProblem | null;
}

const MEETING_COLUMNS = `id, account_id, title, source, status, consent_confirmed_at, language_hint, duration_seconds,
  keep_audio, transcribed_at, audio_delete_after, transcript_key, summary, trashed_at, purge_at, started_at, ended_at,
  last_chunk_at, upload_key, upload_mime, upload_size_bytes, finish_reason, failure_code, created_at,
  people, people_problem`;

export interface ChunkRow {
  id: string;
  seq: number;
  storage_key: string | null;
  duration_seconds: number | null;
  status: ChunkStatus;
  transcript_text: string | null;
  /** RULE-184: times in seconds from the start of the part. */
  transcript_lines: { lines: { at: number; text: string }[] } | null;
  size_bytes: number | null;
  mime_type: string | null;
  error_code: string | null;
  /** CR-037: the video of the same 5 minutes. `size_bytes` counts sound and video together. */
  video_key: string | null;
  updated_at: Date;
}

const CHUNK_COLUMNS = `id, seq, storage_key, duration_seconds, status, transcript_text, transcript_lines, size_bytes, mime_type, error_code,
  video_key, updated_at`;

export interface MomRow {
  status: 'draft' | 'saved';
  content: Record<string, unknown>;
  language: 'ar' | 'en';
  saved_at: Date | null;
}

export async function insertMeeting(
  db: Db,
  m: {
    id: string;
    accountId: string;
    title: string | null;
    source: 'recorded' | 'uploaded';
    status: MeetingStatus;
    languageHint: MeetingRow['language_hint'];
    uploadKey: string | null;
    uploadMime: string | null;
    uploadSizeBytes: number | null;
    now: Date;
  },
): Promise<MeetingRow> {
  const [row] = await db.query<MeetingRow>(
    `insert into public.meeting (id, account_id, title, source, status, consent_confirmed_at, language_hint, started_at,
       upload_key, upload_mime, upload_size_bytes, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $10, $6, $10, $7, $8, $9, $10, $10)
     returning ${MEETING_COLUMNS}`,
    [
      m.id,
      m.accountId,
      m.title,
      m.source,
      m.status,
      m.languageHint,
      m.uploadKey,
      m.uploadMime,
      m.uploadSizeBytes,
      m.now,
    ],
  );
  return row as MeetingRow;
}

export async function findMeeting(db: Db, accountId: string, id: string): Promise<MeetingRow | undefined> {
  const [row] = await db.query<MeetingRow>(
    `select ${MEETING_COLUMNS} from public.meeting where account_id = $1 and id = $2`,
    [accountId, id],
  );
  return row;
}

export async function listMeetings(
  db: Db,
  q: { accountId: string; after: { at: string; id: string } | null; limit: number; offset: number },
): Promise<MeetingRow[]> {
  return db.query<MeetingRow>(
    `select ${MEETING_COLUMNS} from public.meeting
     where account_id = $1 and trashed_at is null
       and ($2::timestamptz is null or (created_at, id) < ($2::timestamptz, $3::uuid))
     order by created_at desc, id desc limit $4 offset $5`,
    [q.accountId, q.after?.at ?? null, q.after?.id ?? null, q.limit, q.offset],
  );
}

export async function countMeetings(db: Db, accountId: string): Promise<number> {
  const [row] = await db.query<{ n: number }>(
    `select count(*)::int as n from public.meeting where account_id = $1 and trashed_at is null`,
    [accountId],
  );
  return row?.n ?? 0;
}

/** RULE-180: the person's meetings of some days (their local dates), newest first; the Trash is never in it. */
export async function findMeetings(
  db: Db,
  q: { accountId: string; from: string | null; to: string | null; zone: string; limit: number },
): Promise<MeetingRow[]> {
  return db.query<MeetingRow>(
    `select ${MEETING_COLUMNS} from public.meeting
     where account_id = $1 and trashed_at is null
       and ($2::date is null or (coalesce(started_at, created_at) at time zone $4::text)::date >= $2::date)
       and ($3::date is null or (coalesce(started_at, created_at) at time zone $4::text)::date <= $3::date)
     order by coalesce(started_at, created_at) desc, id desc limit $5`,
    [q.accountId, q.from, q.to, q.zone, q.limit],
  );
}

/** RULE-180: only the Coordinator reads meetings, and only when there is one. */
export async function meetingAccess(
  db: Db,
  accountId: string,
  agentId: string,
): Promise<{ coordinator: boolean; meetings: boolean }> {
  const [row] = await db.query<{ coordinator: boolean; meetings: boolean }>(
    `select exists (select 1 from public.agent where account_id = $1 and id = $2 and is_coordinator) as coordinator,
            exists (select 1 from public.meeting where account_id = $1 and trashed_at is null) as meetings`,
    [accountId, agentId],
  );
  return row ?? { coordinator: false, meetings: false };
}

export async function updateMeeting(
  db: Db,
  accountId: string,
  id: string,
  set: Partial<{
    title: string | null;
    status: MeetingStatus;
    keepAudio: boolean;
    durationSeconds: number;
    transcribedAt: Date;
    transcriptKey: string;
    summary: string | null;
    endedAt: Date;
    lastChunkAt: Date;
    uploadKey: string | null;
    finishReason: FinishReason;
    failureCode: string | null;
    trashedAt: Date | null;
  }>,
  now: Date,
): Promise<MeetingRow | undefined> {
  const has = (k: keyof typeof set) => Object.hasOwn(set, k);
  const [row] = await db.query<MeetingRow>(
    `update public.meeting set
       title = case when $3::boolean then $4 else title end,
       status = coalesce($5, status),
       keep_audio = coalesce($6, keep_audio),
       duration_seconds = coalesce($7, duration_seconds),
       transcribed_at = coalesce($8, transcribed_at),
       transcript_key = coalesce($9, transcript_key),
       summary = case when $10::boolean then $11 else summary end,
       ended_at = coalesce($12, ended_at),
       last_chunk_at = coalesce($13, last_chunk_at),
       upload_key = case when $14::boolean then $15 else upload_key end,
       upload_size_bytes = case when $14::boolean and $15::text is null then null else upload_size_bytes end,
       finish_reason = coalesce($16, finish_reason),
       failure_code = case when $17::boolean then $18 else failure_code end,
       trashed_at = case when $19::boolean then $20::timestamptz else trashed_at end,
       updated_at = $21
     where account_id = $1 and id = $2
     returning ${MEETING_COLUMNS}`,
    [
      accountId,
      id,
      has('title'),
      set.title ?? null,
      set.status ?? null,
      set.keepAudio ?? null,
      set.durationSeconds ?? null,
      set.transcribedAt ?? null,
      set.transcriptKey ?? null,
      has('summary'),
      set.summary ?? null,
      set.endedAt ?? null,
      set.lastChunkAt ?? null,
      has('uploadKey'),
      set.uploadKey ?? null,
      set.finishReason ?? null,
      has('failureCode'),
      set.failureCode ?? null,
      has('trashedAt'),
      set.trashedAt ?? null,
      now,
    ],
  );
  return row;
}

/** Moves a meeting from one status to another only if it is still in `from` (one runner wins). */
export async function transitionMeeting(
  db: Db,
  accountId: string,
  id: string,
  from: MeetingStatus[],
  to: MeetingStatus,
  now: Date,
  options: { requireChunksDone?: boolean; staleSummarisingSeconds?: number } = {},
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `update public.meeting m set status = $4, updated_at = $5
     where m.account_id = $1 and m.id = $2
       and (m.status = any($3::text[])
            or ($7::double precision is not null and m.status = 'summarising'
                and m.updated_at < now() - make_interval(secs => $7::double precision)))
       and (not $6::boolean or not exists (
         select 1 from public.meeting_chunk c
         where c.meeting_id = m.id and c.account_id = m.account_id and c.status in ('uploaded', 'transcribing')))
     returning m.id`,
    [
      accountId,
      id,
      from,
      to,
      now,
      options.requireChunksDone ?? false,
      options.staleSummarisingSeconds ?? null,
    ],
  );
  return rows.length > 0;
}

export async function chunks(db: Db, accountId: string, meetingId: string): Promise<ChunkRow[]> {
  return db.query<ChunkRow>(
    `select ${CHUNK_COLUMNS} from public.meeting_chunk where account_id = $1 and meeting_id = $2 order by seq`,
    [accountId, meetingId],
  );
}

export async function findChunk(
  db: Db,
  accountId: string,
  meetingId: string,
  seq: number,
): Promise<ChunkRow | undefined> {
  const [row] = await db.query<ChunkRow>(
    `select ${CHUNK_COLUMNS} from public.meeting_chunk where account_id = $1 and meeting_id = $2 and seq = $3`,
    [accountId, meetingId, seq],
  );
  return row;
}

/** A chunk uploaded (again): back to `uploaded` for transcription. */
export async function upsertChunk(
  db: Db,
  c: {
    accountId: string;
    meetingId: string;
    seq: number;
    storageKey: string;
    durationSeconds: number | null;
    sizeBytes: number | null;
    mimeType: string | null;
    now: Date;
  },
): Promise<ChunkRow> {
  const [row] = await db.query<ChunkRow>(
    `insert into public.meeting_chunk (account_id, meeting_id, seq, storage_key, duration_seconds, size_bytes, mime_type,
       status, created_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, 'uploaded', $8, $8)
     on conflict (meeting_id, seq) do update set storage_key = excluded.storage_key,
       duration_seconds = coalesce(excluded.duration_seconds, meeting_chunk.duration_seconds),
       size_bytes = nullif(coalesce(excluded.size_bytes, 0) + coalesce(meeting_chunk.video_bytes, 0), 0), mime_type = coalesce(excluded.mime_type, meeting_chunk.mime_type),
       status = 'uploaded', transcript_text = null, transcript_lines = null, error_code = null, updated_at = excluded.updated_at
     returning ${CHUNK_COLUMNS}`,
    [c.accountId, c.meetingId, c.seq, c.storageKey, c.durationSeconds, c.sizeBytes, c.mimeType, c.now],
  );
  return row as ChunkRow;
}

/** CR-037: the video of a part whose sound is stored. False: there is no such part, or its recording was deleted. */
export async function setChunkVideo(
  db: Db,
  v: { accountId: string; meetingId: string; seq: number; key: string; bytes: number; now: Date },
): Promise<boolean> {
  const rows = await db.query(
    `update public.meeting_chunk set video_key = $4, video_bytes = $5::integer,
       size_bytes = coalesce(size_bytes, 0) - coalesce(video_bytes, 0) + $5::integer, updated_at = $6
     where account_id = $1 and meeting_id = $2 and seq = $3 and storage_key is not null returning id`,
    [v.accountId, v.meetingId, v.seq, v.key, v.bytes, v.now],
  );
  return rows.length > 0;
}

export async function updateChunk(
  db: Db,
  accountId: string,
  id: string,
  set: {
    status: ChunkStatus;
    transcript?: string | null;
    lines?: { at: number; text: string }[] | null;
    durationSeconds?: number | null;
    errorCode?: string | null;
    mimeType?: string;
  },
  now: Date,
): Promise<void> {
  await db.query(
    `update public.meeting_chunk set status = $3,
       transcript_text = case when $4::boolean then $5 else transcript_text end,
       transcript_lines = case when $4::boolean then $10::jsonb else transcript_lines end,
       duration_seconds = coalesce($6, duration_seconds),
       error_code = $7, updated_at = $8, mime_type = coalesce($9, mime_type)
     where account_id = $1 and id = $2`,
    [
      accountId,
      id,
      set.status,
      set.transcript !== undefined,
      set.transcript ?? null,
      set.durationSeconds ?? null,
      set.errorCode ?? null,
      now,
      set.mimeType ?? null,
      set.lines ? jsonParam({ lines: set.lines }) : null,
    ],
  );
}

export async function findMom(db: Db, accountId: string, meetingId: string): Promise<MomRow | undefined> {
  const [row] = await db.query<MomRow>(
    `select status, content, language, saved_at from public.mom where account_id = $1 and meeting_id = $2`,
    [accountId, meetingId],
  );
  return row;
}

export async function upsertMom(
  db: Db,
  m: {
    accountId: string;
    meetingId: string;
    status: 'draft' | 'saved';
    content: Record<string, unknown>;
    language: 'ar' | 'en';
    savedAt: Date | null;
    now: Date;
  },
): Promise<MomRow> {
  const [row] = await db.query<MomRow>(
    `insert into public.mom (meeting_id, account_id, status, content, language, saved_at, created_at, updated_at)
     values ($1, $2, $3, $4::jsonb, $5, $6, $7, $7)
     on conflict (meeting_id) do update set status = excluded.status, content = excluded.content,
       language = excluded.language, saved_at = excluded.saved_at, updated_at = excluded.updated_at
     returning status, content, language, saved_at`,
    [m.meetingId, m.accountId, m.status, jsonParam(m.content), m.language, m.savedAt, m.now],
  );
  return row as MomRow;
}

/** Meetings still recording whose last chunk (or start) is older than `before` (EC-040). */
export async function idleRecordings(db: Db, accountId: string, before: Date): Promise<string[]> {
  const rows = await db.query<{ id: string }>(
    `select id from public.meeting where account_id = $1 and status = 'recording'
       and coalesce(last_chunk_at, started_at, created_at) <= $2`,
    [accountId, before],
  );
  return rows.map((r) => r.id);
}

/** RULE-064: meetings 30 days in the Trash. */
export async function expiredMeetings(db: Db, accountId: string, now: Date): Promise<{ id: string }[]> {
  return db.query(
    `select id from public.meeting where account_id = $1 and trashed_at is not null and purge_at <= $2`,
    [accountId, now],
  );
}

/** RULE-181: holds a meeting of the Trash until the end of the transaction and gives its files; null: it is not in the Trash. */
export async function lockTrashed(tx: Db, accountId: string, id: string): Promise<string[] | null> {
  const [row] = await tx.query<{ transcript_key: string | null; upload_key: string | null }>(
    `select transcript_key, upload_key from public.meeting
     where account_id = $1 and id = $2 and trashed_at is not null for update`,
    [accountId, id],
  );
  if (!row) return null;
  const parts = await tx.query<{ key: string | null }>(
    `select unnest(array[storage_key, video_key]) as key from public.meeting_chunk
     where account_id = $1 and meeting_id = $2`,
    [accountId, id],
  );
  return [row.transcript_key, row.upload_key, ...parts.map((p) => p.key)].filter((key) => key !== null);
}

export async function deleteTrashed(tx: Db, accountId: string, id: string): Promise<void> {
  await tx.query(`delete from public.meeting where account_id = $1 and id = $2 and trashed_at is not null`, [
    accountId,
    id,
  ]);
}

/** RULE-182: at most 40 pictures for a meeting, counted before the call to the AI. False: the meeting is over or has them all. */
export async function claimPicture(db: Db, accountId: string, id: string, max: number): Promise<boolean> {
  const rows = await db.query(
    `update public.meeting set people_pictures = people_pictures + 1
     where account_id = $1 and id = $2 and source = 'recorded' and status = 'recording' and trashed_at is null
       and people_pictures < $3 returning id`,
    [accountId, id, max],
  );
  return rows.length > 0;
}

/** Two pictures can be read at the same time, so the row is held while the lists are joined. */
export async function changePeople(
  db: Db,
  accountId: string,
  id: string,
  change: (known: string[]) => string[],
  problem: PeopleProblem,
): Promise<string[]> {
  return db.transaction(async (tx) => {
    const [row] = await tx.query<{ people: string[] }>(
      `select people from public.meeting where account_id = $1 and id = $2 for update`,
      [accountId, id],
    );
    const people = change(row?.people ?? []);
    await tx.query(
      `update public.meeting set people = $3, people_problem = $4 where account_id = $1 and id = $2`,
      [accountId, id, people, people.length > 0 ? null : problem],
    );
    return people;
  });
}

/** The name the person chose in the settings (RULE-081). */
export async function ownName(db: Db): Promise<string | null> {
  const [row] = await db.query<{ display_name: string | null }>(
    `select display_name from public.app_user where id = app.current_user_id()`,
  );
  return row?.display_name?.trim() || null;
}
