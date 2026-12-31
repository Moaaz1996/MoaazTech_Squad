import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { POST as completeChunk } from '@/app/api/v1/meetings/[meetingId]/chunks/[seq]/complete/route';
import { POST as chunkUrl } from '@/app/api/v1/meetings/[meetingId]/chunks/upload-url/route';
import { POST as finish } from '@/app/api/v1/meetings/[meetingId]/finish/route';
import { PUT as saveMom } from '@/app/api/v1/meetings/[meetingId]/mom/route';
import { POST as momTasks } from '@/app/api/v1/meetings/[meetingId]/mom/tasks/route';
import {
  DELETE as trashMeeting,
  GET as getMeeting,
  PATCH as patchMeeting,
} from '@/app/api/v1/meetings/[meetingId]/route';
import { GET as listMeetings, POST as createMeeting } from '@/app/api/v1/meetings/route';
import { POST as transcribe } from '@/app/api/v1/speech/transcriptions/route';
import { GET as listTasks } from '@/app/api/v1/tasks/route';
import { POST as restoreItem } from '@/app/api/v1/trash/[itemType]/[itemId]/restore/route';
import { setContainerForTests } from '@/app/_server/container';
import { createKeyring } from '@/lib/crypto/envelope';
import { storeSecret } from '@/lib/crypto/secrets';

import { wavBytes, webmOpusBytes } from '../support/audio';
import { transcriptions } from '../support/fake-upstream';
import { contractErrors } from '../support/openapi';
import { APP_ORIGIN, apiRequest, call, createTestApp, signInOwner, type TestApp } from './support/app';

/**
 * Slice 6 meetings and voice: US-035 consent and recording (API-083..086; RULE-033, RULE-034, RULE-036, EC-039,
 * EC-040), US-036 transcript and summary (EC-041), US-037 MoM and tasks (API-088..090; RULE-035), US-038 upload
 * (RULE-071, EC-061), US-018 voice input (API-093; RULE-010, EC-024, EC-025). Fake speech service, fake models and
 * in-memory object storage; audio fixtures are generated (WAV at a low sample rate keeps hours small).
 */

let app: TestApp;
let cookie: string;
const keyring = createKeyring(Buffer.alloc(32, 7).toString('base64'), 1);
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

const MOM_JSON = JSON.stringify({
  title: 'Budget review',
  participants: ['Moaaz', 'Sara'],
  topics: ['Budget', 'Delivery'],
  decisions: ['Deliver on Thursday'],
  actionItems: [
    { text: 'Send the proposal', owner: 'Sara', dueDate: '2026-12-01' },
    { text: 'Book the room', owner: null, dueDate: null },
    { text: 'Share the minutes', owner: 'Moaaz', dueDate: 'not a date' },
  ],
  openIssues: ['Vendor price'],
});

interface MeetingView {
  id: string;
  title: string;
  status: string;
  consentConfirmedAt: string;
  keepAudio: boolean;
  audioDeleteAfter: string | null;
  failureCode: string | null;
  durationSeconds: number | null;
  chunks?: { seq: number; status: string }[];
  transcript?: string | null;
  summary?: string | null;
  mom?: {
    status: string;
    title: string;
    language: string;
    actionItems: { text: string; owner: string | null; dueDate: string | null }[];
    participants: string[];
    topics: string[];
    decisions: string[];
    openIssues: string[];
    savedAt: string | null;
    dateTime?: string;
  } | null;
}

async function addConnection(purpose: 'chat' | 'speech', provider: string, key: string): Promise<void> {
  const secretId = await storeSecret(app.db, keyring, app.owner.accountId, key);
  const [row] = await app.db.query<{ id: string }>(
    `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
     values ($1, $2, 'primary', $3, 'a9F2', $4, 'active', now()) returning id`,
    [app.owner.accountId, purpose, provider, secretId],
  );
  if (purpose === 'chat') {
    await app.db.query(
      `insert into ops.model_list_cache (connection_id, account_id, models, fetched_at)
       values ($1, $2, '{"items":[{"id":"fast-model-1"}]}'::jsonb, now())`,
      [row!.id, app.owner.accountId],
    );
  }
  await app.db.query(
    `insert into public.data_transfer_ack (account_id, provider, notice_version) values ($1, $2, 2)
     on conflict do nothing`,
    [app.owner.accountId, provider],
  );
}

beforeAll(async () => {
  app = await createTestApp({ SESSION_IDLE_MINUTES: '200000', SESSION_MAX_HOURS: '200000' });
  cookie = await signInOwner(app);
});
afterAll(async () => {
  await app.close();
});
beforeEach(async () => {
  setContainerForTests(app.container);
  await app.settle();
  app.models.reset();
  app.store.reset();
  transcriptions.length = 0;
  for (const table of [
    'public.meeting',
    'public.task',
    'public.notification',
    'ops.job',
    'ops.idempotency_key',
    'ops.rate_limit_bucket',
    'public.ai_connection',
    'public.data_transfer_ack',
  ]) {
    await app.db.query(`delete from ${table}`);
  }
  await app.db.query(`update public.owner_settings set time_zone = 'Asia/Riyadh', report_language = 'en'`);
  await addConnection('speech', 'groq', 'sk-valid-speech-a9F2');
  await addConnection('chat', 'openai', 'sk-valid-chat-a9F2');
  app.models.use((_target, call) =>
    call.system.includes('Minutes of Meeting')
      ? { chunks: [MOM_JSON] }
      : { chunks: ['The team reviewed the budget and agreed to deliver on Thursday.'] },
  );
});

function req(method: string, path: string, body?: unknown) {
  return apiRequest(method, path, { cookie, body, headers: { 'idempotency-key': randomUUID() } });
}

async function create(body: Record<string, unknown>): Promise<Response> {
  return call(createMeeting, req('POST', '/meetings', body));
}

async function get(id: string): Promise<MeetingView> {
  const res = await call(getMeeting, req('GET', `/meetings/${id}`), { meetingId: id });
  expect(res.status).toBe(200);
  const body = (await res.json()) as MeetingView;
  expect(contractErrors('Meeting', body)).toEqual([]);
  return body;
}

/** The recorder: signed URL → PUT to storage → complete. */
async function recordChunk(id: string, seq: number, bytes: Uint8Array, seconds = 4): Promise<Response> {
  const url = await call(
    chunkUrl,
    req('POST', `/meetings/${id}/chunks/upload-url`, {
      seq,
      sizeBytes: bytes.byteLength,
      durationSeconds: seconds,
    }),
    { meetingId: id },
  );
  expect(url.status).toBe(201);
  const signed = (await url.json()) as { uploadUrl: string; headers: Record<string, string> };
  expect(contractErrors('SignedUpload', signed)).toEqual([]);
  expect(signed.headers['Content-Type']).toBe('application/octet-stream');
  const key = decodeURIComponent(new URL(signed.uploadUrl).pathname.slice(1));
  app.store.upload(key, bytes);
  return call(completeChunk, req('POST', `/meetings/${id}/chunks/${seq}/complete`), {
    meetingId: id,
    seq: String(seq),
  });
}

async function startRecording(languageHint = 'auto'): Promise<string> {
  const res = await create({ source: 'recorded', consentConfirmed: true, languageHint });
  expect(res.status).toBe(201);
  const body = (await res.json()) as { meeting: MeetingView; upload: unknown };
  expect(contractErrors('CreateMeetingResponse', body)).toEqual([]);
  return body.meeting.id;
}

describe('US-035 consent and recording (API-083..086)', () => {
  it('US-035 TC-114 without consent nothing starts (422 CONSENT_REQUIRED, EC-039)', async () => {
    const res = await create({ source: 'recorded', consentConfirmed: false });
    expect(res.status).toBe(422);
    expect(((await res.json()) as { code: string }).code).toBe('CONSENT_REQUIRED');
    expect(await app.db.query(`select 1 from public.meeting`)).toHaveLength(0);
  });

  it('US-035 TC-115 consent is stored with the time; a speech connection and its notice are required', async () => {
    const id = await startRecording();
    const meeting = await get(id);
    expect(meeting.consentConfirmedAt).toBe(app.clock.now().toISOString());
    expect(meeting.status).toBe('recording');
    await app.db.query(`delete from public.data_transfer_ack where provider = 'groq'`);
    expect((await create({ source: 'recorded', consentConfirmed: true })).status).toBe(428);
    await app.db.query(`delete from public.ai_connection where purpose = 'speech'`);
    const none = await create({ source: 'recorded', consentConfirmed: true });
    expect(none.status).toBe(409);
    expect(((await none.json()) as { code: string }).code).toBe('NO_SPEECH_CONNECTION');
  });

  it('US-036 TC-119/US-037 TC-121 chunks are transcribed; stop → transcript, summary and a MoM draft', async () => {
    const id = await startRecording('en');
    const completed = await recordChunk(id, 0, wavBytes(4));
    expect(completed.status).toBe(202);
    expect(contractErrors('MeetingChunk', await completed.json())).toEqual([]);
    expect((await recordChunk(id, 1, wavBytes(4))).status).toBe(202);
    await app.settle();
    expect(transcriptions.map((t) => t.language)).toEqual(['en', 'en']);
    expect(transcriptions[0]?.model).toBe('whisper-large-v3');
    const res = await call(finish, req('POST', `/meetings/${id}/finish`, { reason: 'stopped' }), {
      meetingId: id,
    });
    expect(res.status).toBe(202);
    await app.settle();
    const meeting = await get(id);
    expect(meeting.status).toBe('ready');
    expect(meeting.chunks).toEqual([
      { seq: 0, status: 'transcribed' },
      { seq: 1, status: 'transcribed' },
    ]);
    expect(meeting.transcript).toMatch(/budget.*\n\n.*budget/s);
    expect(meeting.summary).toMatch(/reviewed the budget/);
    expect(meeting.title).toBe('Budget review');
    // RULE-035 structure; a draft until saved.
    expect(meeting.mom).toMatchObject({
      status: 'draft',
      title: 'Budget review',
      participants: [], // a name that is said is not somebody who is there (DEF-057)
      topics: ['Budget', 'Delivery'],
      decisions: ['Deliver on Thursday'],
      openIssues: ['Vendor price'],
      language: 'en',
      savedAt: null,
    });
    expect(meeting.mom?.actionItems[2]).toEqual({ text: 'Share the minutes', owner: 'Moaaz', dueDate: null });
    // RULE-036: audio deleted 30 days after the transcript.
    expect(new Date(meeting.audioDeleteAfter!).getTime() - app.clock.now().getTime()).toBe(30 * DAY);
    const momCall = app.models.calls.find((c) => c.system.includes('Minutes of Meeting'));
    expect(momCall?.system).toMatch(/in English/);
    expect(momCall?.messages[0]?.text).toMatch(/<<<TRANSCRIPT/);
    // A finished meeting accepts no more chunks.
    const late = await call(
      chunkUrl,
      req('POST', `/meetings/${id}/chunks/upload-url`, { seq: 2, sizeBytes: 10, durationSeconds: 5 }),
      { meetingId: id },
    );
    expect(late.status).toBe(409);
    const notice = await app.db.query<{ title: string }>(`select title from public.notification`);
    expect(notice.map((n) => n.title)).toEqual(['Meeting transcript and minutes ready']);
  });

  it('US-036 TC-120 a mainly Arabic meeting mixing English keeps both; the MoM is in Arabic (EC-041)', async () => {
    const id = await startRecording('mixed');
    await recordChunk(id, 0, wavBytes(3));
    await call(finish, req('POST', `/meetings/${id}/finish`, { reason: 'stopped' }), { meetingId: id });
    await app.settle();
    expect(transcriptions[0]?.language).toBeNull(); // the provider detects and keeps both languages
    const meeting = await get(id);
    expect(meeting.transcript).toMatch(/الميزانية/);
    expect(meeting.transcript).toMatch(/proposal deadline/);
    expect(meeting.mom?.language).toBe('ar');
    expect(app.models.calls.find((c) => c.system.includes('Minutes of Meeting'))?.system).toMatch(
      /in Arabic/,
    );
  });

  it('US-035 TC-117/EC-040 an interrupted recording is finished by the server after 15 minutes', async () => {
    const id = await startRecording('en');
    await recordChunk(id, 0, wavBytes(3));
    await app.settle();
    app.clock.advance(14 * MINUTE);
    await app.tick();
    expect((await get(id)).status).toBe('recording');
    app.clock.advance(2 * MINUTE + 5_000);
    await app.tick();
    await app.settle();
    const meeting = await get(id);
    expect(meeting.status).toBe('ready');
    expect(meeting.transcript).toMatch(/budget/);
    const [row] = await app.db.query<{ finish_reason: string }>(`select finish_reason from public.meeting`);
    expect(row?.finish_reason).toBe('interrupted');
  });

  it('US-035 TC-116 3-hour limit: chunk seq 0–35 only; at the limit what was recorded is kept', async () => {
    const id = await startRecording('en');
    for (let seq = 0; seq < 35; seq++) {
      await app.db.query(
        `insert into public.meeting_chunk (account_id, meeting_id, seq, storage_key, duration_seconds, status, transcript_text)
         values ($1, $2, $3, $4, 300, 'transcribed', 'part')`,
        [app.owner.accountId, id, seq, `meeting-audio/${seq}`],
      );
    }
    const over = await call(
      chunkUrl,
      req('POST', `/meetings/${id}/chunks/upload-url`, { seq: 36, sizeBytes: 10, durationSeconds: 300 }),
      { meetingId: id },
    );
    expect(over.status).toBe(400);
    expect((await recordChunk(id, 35, wavBytes(3), 300)).status).toBe(202);
    await app.settle();
    const res = await call(finish, req('POST', `/meetings/${id}/finish`, { reason: 'limit_reached' }), {
      meetingId: id,
    });
    expect(res.status).toBe(202);
    await app.settle();
    const meeting = await get(id);
    expect(meeting.chunks).toHaveLength(36);
    expect(meeting.status).toBe('ready');
    expect(meeting.failureCode).toBeNull();
    expect(meeting.durationSeconds).toBeLessThanOrEqual(10_800);
  });

  it('US-035 silence everywhere → failed with no speech; a missing chunk upload → 409', async () => {
    const id = await startRecording('en');
    const url = await call(
      chunkUrl,
      req('POST', `/meetings/${id}/chunks/upload-url`, { seq: 0, sizeBytes: 100, durationSeconds: 3 }),
      { meetingId: id },
    );
    expect(url.status).toBe(201);
    const early = await call(completeChunk, req('POST', `/meetings/${id}/chunks/0/complete`), {
      meetingId: id,
      seq: '0',
    });
    expect(early.status).toBe(409);
    await recordChunk(id, 0, wavBytes(3, { silent: true }));
    await call(finish, req('POST', `/meetings/${id}/finish`, { reason: 'stopped' }), { meetingId: id });
    await app.settle();
    const meeting = await get(id);
    expect(meeting.status).toBe('failed');
    // CR-005 §6.1 point 2 (DEV-58): the API names the reason.
    expect(meeting.failureCode).toBe('SPEECH_NOT_RECOGNISED');
    expect(meeting.mom).toBeNull();
  });
});

describe('US-037 MoM saved and turned into tasks (API-089, API-090)', () => {
  async function readyMeeting(): Promise<string> {
    const id = await startRecording('en');
    await recordChunk(id, 0, wavBytes(3));
    await call(finish, req('POST', `/meetings/${id}/finish`, { reason: 'stopped' }), { meetingId: id });
    await app.settle();
    return id;
  }

  it('US-037 TC-122 DEV-59 three action items → three tasks with their assignee and due date where stated', async () => {
    const id = await readyMeeting();
    const res = await call(
      momTasks,
      req('POST', `/meetings/${id}/mom/tasks`, { actionItemIndexes: [0, 1, 2] }),
      {
        meetingId: id,
      },
    );
    expect(res.status).toBe(201);
    const body = (await res.json()) as { ids: string[] };
    expect(contractErrors('CreatedIds', body)).toEqual([]);
    expect(body.ids).toHaveLength(3);
    const tasks = (await (await call(listTasks, req('GET', '/tasks?limit=10'))).json()) as {
      items: {
        title: string;
        assignee: string | null;
        dueAt: string | null;
        priority: string;
        status: string;
        sourceMeetingId: string;
      }[];
    };
    const byTitle = Object.fromEntries(tasks.items.map((t) => [t.title, t]));
    // Due 17:00 in the owner's zone on the stated date.
    for (const task of tasks.items) expect(contractErrors('Task', task)).toEqual([]);
    // DEV-59 (b): the action item's owner is the task's assignee; the title is the action item's text.
    expect(byTitle['Send the proposal']).toMatchObject({
      assignee: 'Sara',
      dueAt: '2026-12-01T14:00:00.000Z',
      priority: 'medium',
      status: 'todo',
      sourceMeetingId: id,
    });
    expect(byTitle['Book the room']).toMatchObject({ assignee: null, dueAt: null });
    expect(byTitle['Share the minutes']).toMatchObject({ assignee: 'Moaaz', dueAt: null });
    const bad = await call(momTasks, req('POST', `/meetings/${id}/mom/tasks`, { actionItemIndexes: [7] }), {
      meetingId: id,
    });
    expect(bad.status).toBe(400);
  });

  it('US-037 TC-121 the edited MoM is saved and is no longer a draft', async () => {
    const id = await readyMeeting();
    const draft = (await get(id)).mom!;
    const edited = { ...draft, status: 'draft', decisions: ['Deliver on Thursday', 'Hire a designer'] };
    delete (edited as { savedAt?: unknown }).savedAt;
    const res = await call(saveMom, apiRequest('PUT', `/meetings/${id}/mom`, { cookie, body: edited }), {
      meetingId: id,
    });
    expect(res.status).toBe(200);
    const saved = (await res.json()) as { status: string; savedAt: string; decisions: string[] };
    expect(contractErrors('Mom', saved)).toEqual([]);
    expect(saved).toMatchObject({ status: 'saved', savedAt: app.clock.now().toISOString() });
    expect((await get(id)).mom?.decisions).toEqual(['Deliver on Thursday', 'Hire a designer']);
    const missing = await call(
      saveMom,
      apiRequest('PUT', `/meetings/${id}/mom`, { cookie, body: { ...edited, title: '' } }),
      { meetingId: id },
    );
    expect(missing.status).toBe(400);
  });

  it('US-035 keep audio, rename, list, Trash and restore (API-087, API-091, API-092, API-107)', async () => {
    const id = await readyMeeting();
    const kept = await call(
      patchMeeting,
      apiRequest('PATCH', `/meetings/${id}`, { cookie, body: { keepAudio: true, title: 'Q4 budget' } }),
      {
        meetingId: id,
      },
    );
    expect((await kept.json()) as MeetingView).toMatchObject({
      keepAudio: true,
      audioDeleteAfter: null,
      title: 'Q4 budget',
    });
    const list = (await (await call(listMeetings, req('GET', '/meetings'))).json()) as {
      items: MeetingView[];
    };
    expect(list.items.map((m) => m.title)).toEqual(['Q4 budget']);
    expect(list.items[0]).not.toHaveProperty('transcript');
    expect((await call(trashMeeting, req('DELETE', `/meetings/${id}`), { meetingId: id })).status).toBe(204);
    expect((await call(getMeeting, req('GET', `/meetings/${id}`), { meetingId: id })).status).toBe(404);
    const restored = await call(restoreItem, req('POST', `/trash/meeting/${id}/restore`), {
      itemType: 'meeting',
      itemId: id,
    });
    expect(restored.status).toBe(204);
    // After 30 days in the Trash the meeting, its audio and transcript are deleted for good (RULE-064).
    await call(trashMeeting, req('DELETE', `/meetings/${id}`), { meetingId: id });
    app.clock.advance(30 * DAY + MINUTE);
    await call(listMeetings, req('GET', '/meetings'));
    expect(await app.db.query(`select 1 from public.meeting where id = $1`, [id])).toHaveLength(0);
    expect(app.store.objects.size).toBe(0);
  });
});

describe('US-038 uploaded recordings (RULE-071, RULE-034, EC-061)', () => {
  async function upload(seconds: number, sizeBytes?: number, languageHint = 'en') {
    const bytes = wavBytes(seconds, { rate: 100 });
    const res = await create({
      source: 'uploaded',
      consentConfirmed: true,
      languageHint,
      file: { mimeType: 'audio/wav', sizeBytes: sizeBytes ?? bytes.byteLength },
    });
    return { res, bytes };
  }

  async function uploadAndFinish(seconds: number): Promise<MeetingView> {
    const { res, bytes } = await upload(seconds);
    expect(res.status).toBe(201);
    const body = (await res.json()) as { meeting: MeetingView; upload: { uploadUrl: string } };
    expect(contractErrors('CreateMeetingResponse', body)).toEqual([]);
    expect(body.meeting.status).toBe('uploading');
    const key = decodeURIComponent(new URL(body.upload.uploadUrl).pathname.slice(1));
    app.store.upload(key, bytes);
    const done = await call(
      finish,
      req('POST', `/meetings/${body.meeting.id}/finish`, { reason: 'upload_complete' }),
      {
        meetingId: body.meeting.id,
      },
    );
    expect(done.status).toBe(202);
    await app.settle();
    return get(body.meeting.id);
  }

  it('US-038 TC-123 a 1-hour file with consent → transcript, summary and MoM draft', async () => {
    const meeting = await uploadAndFinish(3600);
    expect(meeting.status).toBe('ready');
    expect(meeting.chunks).toHaveLength(12);
    expect(meeting.durationSeconds).toBe(3600);
    expect(meeting.mom?.status).toBe('draft');
    // The original file is not kept once it is in chunks.
    expect([...app.store.objects.keys()].some((k) => k.includes('/original.'))).toBe(false);
  });

  it('US-038 TC-124 3 hours accepted; 3.5 hours refused naming the 3-hour limit', async () => {
    const three = await uploadAndFinish(3 * 3600);
    expect(three.status).toBe('ready');
    expect(three.chunks).toHaveLength(36);
    await app.db.query(`delete from public.notification`);
    const long = await uploadAndFinish(3.5 * 3600);
    expect(long.status).toBe('failed');
    expect(long.failureCode).toBe('MEETING_LIMIT_REACHED');
    const [alert] = await app.db.query<{ title: string }>(`select title from public.notification`);
    expect(alert?.title).toBe('Meeting audio refused: max 3 hours per meeting');
  });

  it('US-038 TC-184 300 MB accepted; 301 MB refused with "Max 300 MB per audio file"', async () => {
    expect((await upload(60, 300 * 1024 * 1024)).res.status).toBe(201);
    const over = (await upload(60, 301 * 1024 * 1024)).res;
    expect(over.status).toBe(422);
    const problem = (await over.json()) as { code: string; detail: string };
    expect(problem).toMatchObject({ code: 'FILE_TOO_LARGE', detail: 'Max 300 MB per audio file.' });
  });

  it('TD-051 DEF-008 a split job that dies (storage down on every attempt) fails the meeting with a reason', async () => {
    await app.db.query(`delete from public.notification`);
    const realGet = app.store.get.bind(app.store);
    app.store.get = async (key) => {
      if (key.includes('/original.')) throw new Error('STORAGE_GET_FAILED_500');
      return realGet(key);
    };
    try {
      const first = await uploadAndFinish(60);
      expect(first.status).toBe('transcribing'); // the first attempt failed; the job retries
      for (let i = 0; i < 6; i++) {
        app.clock.advance(3 * 60_000);
        await app.tick();
        await app.settle();
      }
      const meeting = await get(first.id);
      expect(meeting).toMatchObject({ status: 'failed', failureCode: 'PROCESSING_FAILED' });
      const titles = (await app.db.query<{ title: string }>(`select title from public.notification`)).map(
        (n) => n.title,
      );
      expect(titles).toEqual(['Meeting recording could not be processed']);
      // The job ended handled (no generic "background task failed" alert on top) and nothing is left to retry.
      const jobs = await app.db.query<{ status: string }>(
        `select status from ops.job where kind = 'meeting.split' and payload->>'meetingId' = $1`,
        [first.id],
      );
      expect(jobs.map((j) => j.status)).toEqual(['succeeded']);
    } finally {
      app.store.get = realGet;
    }
  });

  it('US-038 TC-185 each file names the one limit it breaks (EC-061)', async () => {
    const big = (await upload(7200, 320 * 1024 * 1024)).res;
    expect(((await big.json()) as { detail: string }).detail).toMatch(/300 MB/);
    const long = await uploadAndFinish(3.5 * 3600); // ~1.3 MB, well under 300 MB
    expect(long.status).toBe('failed');
    const titles = (await app.db.query<{ title: string }>(`select title from public.notification`)).map(
      (n) => n.title,
    );
    expect(titles).toEqual(['Meeting audio refused: max 3 hours per meeting']);
    const wrong = await create({
      source: 'uploaded',
      consentConfirmed: true,
      file: { mimeType: 'video/mp4', sizeBytes: 100 },
    });
    expect(((await wrong.json()) as { code: string }).code).toBe('FILE_TYPE_NOT_ALLOWED');
    const noFile = await create({ source: 'uploaded', consentConfirmed: true });
    expect(noFile.status).toBe(400);
  });
});

describe('US-018 voice input (API-093; RULE-010)', () => {
  async function voice(bytes: Uint8Array, type = 'audio/webm', hint?: string): Promise<Response> {
    const form = new FormData();
    form.set('audio', new Blob([bytes as BlobPart], { type }), 'voice.webm');
    if (hint) form.set('languageHint', hint);
    return call(
      transcribe,
      new Request(`${APP_ORIGIN}/api/v1/speech/transcriptions`, {
        method: 'POST',
        headers: {
          cookie,
          origin: APP_ORIGIN,
          'x-requested-with': 'msq',
          'accept-language': 'en',
          'x-account-id': app.owner.accountId,
        },
        body: form,
      }),
    );
  }

  it('US-018 TC-054 the transcript comes back for editing; nothing is stored or sent', async () => {
    const res = await voice(await webmOpusBytes(20), 'audio/webm;codecs=opus', 'ar');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { text: string; empty: boolean };
    expect(contractErrors('TranscriptionResult', body)).toEqual([]);
    expect(body).toMatchObject({ empty: false, text: expect.stringMatching(/الميزانية/) });
    expect(transcriptions[0]?.language).toBe('ar');
    expect(app.store.objects.size).toBe(0);
    expect(await app.db.query(`select 1 from public.message`)).toHaveLength(0);
    expect(await app.db.query(`select 1 from public.note`)).toHaveLength(0);
  });

  it('US-018 TC-297 RULE-083 languageHint ar / en reaches the provider as language; auto, missing or other → none', async () => {
    const clip = await webmOpusBytes(3);
    for (const hint of ['ar', 'en', 'auto', undefined, 'fr']) {
      transcriptions.length = 0;
      await voice(clip, 'audio/webm;codecs=opus', hint);
      expect(transcriptions).toHaveLength(1);
      expect(transcriptions[0]?.language).toBe(hint === 'ar' || hint === 'en' ? hint : null);
      // Model and temperature stay as approved (ADR-008).
      expect(transcriptions[0]).toMatchObject({ model: 'whisper-large-v3', temperature: '0' });
    }
  });

  it('US-018 TC-298 RULE-084 Arabic clips carry the vocabulary hint; English and auto clips carry none', async () => {
    const clip = await webmOpusBytes(3);
    await voice(clip, 'audio/webm;codecs=opus', 'ar');
    const hint = transcriptions[0]?.prompt ?? '';
    expect(hint.startsWith('فريق معاذ، MoaazTech Squad')).toBe(true);
    expect(hint).toContain('محلل الأعمال'); // an enabled agent's Arabic name
    expect(hint).toContain('مدير منتج أول'); // an Arabic role title
    expect(hint).toContain('PM'); // English terms stay in English letters
    expect(hint).not.toContain('إيه بي'); // never spelled out in Arabic letters
    transcriptions.length = 0;
    await voice(clip, 'audio/webm;codecs=opus', 'en');
    await voice(clip, 'audio/webm;codecs=opus', 'auto');
    expect(transcriptions.map((t) => t.prompt)).toEqual([null, null]);
  });

  it('US-018 TC-298 EC-093 a disabled agent is left out of the hint', async () => {
    await app.db.query(`update public.agent set enabled = false where slug = 'product-manager'`);
    const clip = await webmOpusBytes(3);
    await voice(clip, 'audio/webm;codecs=opus', 'ar');
    const hint = transcriptions[0]?.prompt ?? '';
    expect(hint).toContain('محلل الأعمال');
    expect(hint).not.toContain('مدير المنتج');
    await app.db.query(`update public.agent set enabled = true where slug = 'product-manager'`);
  });

  it('US-018 TC-301 EC-094 a silent Arabic clip never returns the hint words', async () => {
    await app.db.query(`delete from public.ai_connection where purpose = 'speech'`);
    await addConnection('speech', 'groq', 'sk-valid-echo-a9F2');
    const res = await voice(wavBytes(3, { silent: true }), 'audio/wav', 'ar');
    expect(transcriptions[0]?.prompt).toBeTruthy(); // the provider did get the hint and echoed it
    expect(res.status).toBe(422);
    expect(((await res.json()) as { code: string }).code).toBe('SPEECH_NOT_RECOGNISED');
  });

  it('US-018 TC-056 silence → 422 SPEECH_NOT_RECOGNISED (EC-024)', async () => {
    const res = await voice(wavBytes(3, { silent: true }), 'audio/wav');
    expect(res.status).toBe(422);
    const problem = (await res.json()) as { code: string; detail: string };
    expect(problem).toMatchObject({
      code: 'SPEECH_NOT_RECOGNISED',
      detail: 'Could not understand, please try again.',
    });
  });

  it('US-018 TC-055 longer than 5 minutes → 422 VOICE_TOO_LONG; over 4 MB → 413 (EC-025)', async () => {
    const res = await voice(wavBytes(330, { rate: 1000 }), 'audio/wav');
    expect(((await res.json()) as { code: string }).code).toBe('VOICE_TOO_LONG');
    expect((await voice(wavBytes(300, { rate: 1000 }), 'audio/wav')).status).toBe(200);
    const huge = await voice(new Uint8Array(4 * 1024 * 1024 + 10), 'audio/webm');
    expect(huge.status).toBe(413);
    expect((await voice(new TextEncoder().encode('not audio'), 'audio/webm')).status).toBe(400);
    expect(transcriptions).toHaveLength(1);
  });

  it('US-018 provider problems: busy → 429 AI_RATE_LIMITED; rejected key → connection invalid + alert', async () => {
    await app.db.query(`delete from public.ai_connection where purpose = 'speech'`);
    await addConnection('speech', 'groq', 'sk-busy-a9F2');
    const busy = await voice(wavBytes(2), 'audio/wav');
    expect(busy.status).toBe(429);
    expect(((await busy.json()) as { code: string }).code).toBe('AI_RATE_LIMITED');
    expect(busy.headers.get('retry-after')).not.toBeNull();
    await app.db.query(`delete from public.ai_connection where purpose = 'speech'`);
    await addConnection('speech', 'groq', 'sk-revoked-a9F2');
    const revoked = await voice(wavBytes(2), 'audio/wav');
    expect(revoked.status).toBe(409);
    const [conn] = await app.db.query<{ status: string }>(
      `select status from public.ai_connection where purpose = 'speech'`,
    );
    expect(conn?.status).toBe('invalid');
    await app.settle();
    const alerts = await app.db.query<{ title: string }>(`select title from public.notification`);
    expect(alerts.map((a) => a.title)).toEqual(['AI key rejected (Groq)']);
    await app.db.query(`delete from public.ai_connection where purpose = 'speech'`);
    expect((await voice(wavBytes(2), 'audio/wav')).status).toBe(409);
  });
});

describe('US-036 failure paths: busy services, long meetings, unreadable files', () => {
  async function finishRecording(id: string): Promise<void> {
    await call(finish, req('POST', `/meetings/${id}/finish`, { reason: 'stopped' }), { meetingId: id });
    await app.settle();
  }

  /** Runs the scheduled retries of failed jobs (the clock jumps past each delay). */
  async function runRetries(times: number, stepMs: number): Promise<void> {
    for (let i = 0; i < times; i++) {
      app.clock.advance(stepMs);
      await app.tick();
      await app.settle();
    }
  }

  it('US-036 the AI service never answers: retried, then failed with the transcript kept and an alert', async () => {
    app.models.use({ status: 500 });
    const id = await startRecording('en');
    await recordChunk(id, 0, wavBytes(3));
    await finishRecording(id);
    expect((await get(id)).status).toBe('transcribing'); // waiting for the retry
    await runRetries(4, 16 * MINUTE);
    const meeting = await get(id);
    expect(meeting.status).toBe('failed');
    expect(meeting.failureCode).toBe('AI_BUSY');
    expect(meeting.transcript).toMatch(/budget/);
    const titles = (await app.db.query<{ title: string }>(`select title from public.notification`)).map(
      (n) => n.title,
    );
    expect(titles).toContain('Meeting summary could not be written');
  });

  it('DEF-002 a run that died while summarising is taken over once its lock has expired', async () => {
    const id = await startRecording('en');
    await recordChunk(id, 0, wavBytes(3));
    await app.settle();
    // As if a finalize run had been stopped mid-way: 'summarising' with no live run.
    // `updated_at` is set by a trigger from the database clock, so the trigger is paused to back-date it.
    const freeze = async (minutesAgo: number) => {
      await app.db.query(`alter table public.meeting disable trigger user`);
      await app.db.query(
        `update public.meeting set status = 'summarising', ended_at = now(),
           updated_at = now() - make_interval(mins => $2) where id = $1`,
        [id, minutesAgo],
      );
      await app.db.query(`alter table public.meeting enable trigger user`);
    };
    await freeze(1);
    await app.container.meetings.finalize(app.owner.accountId, id, false);
    expect((await get(id)).status).toBe('summarising'); // a run may still be working on it
    await freeze(7);
    await app.container.meetings.finalize(app.owner.accountId, id, false);
    expect(await get(id)).toMatchObject({ status: 'ready', failureCode: null });
  });

  it('US-036 a long meeting is summarised in parts first (each call within its input limit)', async () => {
    const id = await startRecording('en');
    for (let seq = 0; seq < 3; seq++) {
      await app.db.query(
        `insert into public.meeting_chunk (account_id, meeting_id, seq, storage_key, duration_seconds, status, transcript_text)
         values ($1, $2, $3, $4, 300, 'transcribed', $5)`,
        [app.owner.accountId, id, seq, `meeting-audio/x/${seq}`, 'We discussed the budget. '.repeat(1_000)],
      );
    }
    await finishRecording(id);
    expect((await get(id)).status).toBe('ready');
    const notes = app.models.calls.filter((c) => c.system.includes('Write detailed notes'));
    expect(notes.length).toBe(2);
    expect(notes.every((c) => (c.messages[0]?.text.length ?? 0) < 41_000)).toBe(true);
  });

  it('US-035 busy speech service: the chunk is retried, then marked failed; the meeting reports no speech', async () => {
    await app.db.query(`delete from public.ai_connection where purpose = 'speech'`);
    await addConnection('speech', 'groq', 'sk-busy-speech-a9F2');
    const id = await startRecording('en');
    await recordChunk(id, 0, wavBytes(3));
    await app.settle();
    await runRetries(4, 6 * MINUTE);
    const [chunk] = await app.db.query<{ status: string; error_code: string }>(
      `select status, error_code from public.meeting_chunk`,
    );
    expect(chunk).toEqual({ status: 'failed', error_code: 'AI_BUSY' });
    await finishRecording(id);
    // DEF-001: no chunk was transcribed, so the reason is the chunks' own (busy), not "no speech found".
    expect(await get(id)).toMatchObject({ status: 'failed', failureCode: 'AI_BUSY' });
    // TD-055 DEF-012: and the alert says the recording could not be transcribed, not "no speech".
    const titles = (
      await app.db.query<{ title: string }>(`select title from public.notification where source_id = $1`, [
        id,
      ])
    ).map((n) => n.title);
    expect(titles).toEqual(['Meeting recording could not be transcribed']);
  });

  it('DEF-002 a storage error while summarising puts the meeting back for the retry; the last attempt fails it', async () => {
    const realPut = app.store.put.bind(app.store);
    let failures = 1;
    app.store.put = async (key, body, type) => {
      if (key.startsWith('meeting-text/') && failures-- > 0) throw new Error('storage down');
      return realPut(key, body, type);
    };
    try {
      const id = await startRecording('en');
      await recordChunk(id, 0, wavBytes(3));
      await finishRecording(id);
      expect((await get(id)).status).toBe('transcribing'); // not stuck in 'summarising'
      await runRetries(1, 2 * MINUTE);
      expect(await get(id)).toMatchObject({ status: 'ready', failureCode: null });

      // Storage keeps failing: after the last attempt the meeting is failed with a reason and an alert.
      failures = 100;
      await app.db.query(`delete from public.notification`);
      const other = await startRecording('en');
      await recordChunk(other, 0, wavBytes(3));
      await finishRecording(other);
      await runRetries(4, 16 * MINUTE);
      expect(await get(other)).toMatchObject({ status: 'failed', failureCode: 'INTERNAL_ERROR' });
      const titles = (await app.db.query<{ title: string }>(`select title from public.notification`)).map(
        (n) => n.title,
      );
      expect(titles).toContain('Meeting summary could not be written');
    } finally {
      app.store.put = realPut;
    }
  });

  it('US-038 an upload that is not audio is refused with a reason; out of credit falls back to the backup', async () => {
    const res = await create({
      source: 'uploaded',
      consentConfirmed: true,
      file: { mimeType: 'audio/wav', sizeBytes: 64 },
    });
    const body = (await res.json()) as { meeting: MeetingView; upload: { uploadUrl: string } };
    app.store.upload(
      decodeURIComponent(new URL(body.upload.uploadUrl).pathname.slice(1)),
      new Uint8Array(64),
    );
    await call(finish, req('POST', `/meetings/${body.meeting.id}/finish`, { reason: 'upload_complete' }), {
      meetingId: body.meeting.id,
    });
    await app.settle();
    expect(await get(body.meeting.id)).toMatchObject({ status: 'failed', failureCode: 'FILE_UNREADABLE' });
    const titles = (await app.db.query<{ title: string }>(`select title from public.notification`)).map(
      (n) => n.title,
    );
    expect(titles).toEqual(['Meeting audio could not be read']);

    // Primary out of credit → marked, the backup (OpenAI) transcribes.
    await app.db.query(`delete from public.ai_connection where purpose = 'speech'`);
    await addConnection('speech', 'groq', 'sk-nocredit-a9F2');
    const secretId = await storeSecret(app.db, keyring, app.owner.accountId, 'sk-valid-openai-a9F2');
    await app.db.query(
      `insert into public.ai_connection (account_id, purpose, role, provider, key_last4, secret_id, status, tested_at)
       values ($1, 'speech', 'backup', 'openai', 'a9F2', $2, 'active', now())`,
      [app.owner.accountId, secretId],
    );
    const id = await startRecording('ar');
    await recordChunk(id, 0, wavBytes(3));
    await app.settle();
    expect(transcriptions.at(-1)?.model).toBe('whisper-1');
    const statuses = await app.db.query<{ provider: string; status: string }>(
      `select provider, status from public.ai_connection where purpose = 'speech' order by provider`,
    );
    expect(statuses).toEqual([
      { provider: 'groq', status: 'out_of_credit' },
      { provider: 'openai', status: 'active' },
    ]);
  });

  it('US-018 a provider without speech-to-text is explained (409 NO_SPEECH_CONNECTION)', async () => {
    await app.db.query(`delete from public.ai_connection where purpose = 'speech'`);
    await addConnection('speech', 'anthropic', 'sk-valid-claude-a9F2');
    const form = new FormData();
    form.set('audio', new Blob([wavBytes(2) as BlobPart], { type: 'audio/wav' }), 'v.wav');
    const res = await call(
      transcribe,
      new Request(`${APP_ORIGIN}/api/v1/speech/transcriptions`, {
        method: 'POST',
        headers: {
          cookie,
          origin: APP_ORIGIN,
          'x-requested-with': 'msq',
          'accept-language': 'en',
          'x-account-id': app.owner.accountId,
        },
        body: form,
      }),
    );
    expect(res.status).toBe(409);
    expect(((await res.json()) as { detail: string }).detail).toMatch(/Groq or OpenAI/);
  });
});
