import { z } from 'zod';

/** API-083..092 request schemas (openapi.yaml `meetings` tag). */
export const MEETING_AUDIO_TYPES = [
  'audio/mpeg',
  'audio/mp4',
  'audio/wav',
  'audio/ogg',
  'audio/webm',
] as const;
/** RULE-071 (CR-003): 300 MB per uploaded file. */
export const MAX_MEETING_UPLOAD_BYTES = 300 * 1024 * 1024;
/** RULE-034: 3 hours. */
export const MAX_MEETING_SECONDS = 3 * 60 * 60;
/** ADR-008: 5-minute chunks, ≤ 5 MB each (36 × 5 minutes = 3 hours). */
export const MAX_CHUNK_BYTES = 5 * 1024 * 1024;
export const MAX_CHUNK_SEQ = 35;

export const meetingIdSchema = z.uuid();

export const createMeetingSchema = z.strictObject({
  title: z.string().trim().max(200).optional(),
  source: z.enum(['recorded', 'uploaded']),
  // RULE-033: anything but `true` is refused with CONSENT_REQUIRED (checked by the service).
  consentConfirmed: z.boolean(),
  languageHint: z.enum(['ar', 'en', 'mixed', 'auto']).default('auto'),
  file: z
    .strictObject({
      // Checked by the service (FILE_TYPE_NOT_ALLOWED) so the owner gets the right message.
      mimeType: z.string().min(1).max(100),
      sizeBytes: z.number().int().min(1),
    })
    .optional(),
});
export type CreateMeetingInput = z.infer<typeof createMeetingSchema>;

export const listMeetingsQuerySchema = z.strictObject({
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const chunkUploadSchema = z.strictObject({
  seq: z.number().int().min(0).max(MAX_CHUNK_SEQ),
  sizeBytes: z.number().int().min(1).max(MAX_CHUNK_BYTES),
  durationSeconds: z.number().int().min(1).max(300),
});
export type ChunkUploadInput = z.infer<typeof chunkUploadSchema>;

export const chunkSeqSchema = z.coerce.number().int().min(0).max(MAX_CHUNK_SEQ);

export const finishMeetingSchema = z.strictObject({
  reason: z.enum(['stopped', 'limit_reached', 'upload_complete']),
});

export const updateMeetingSchema = z
  .strictObject({
    title: z.string().trim().min(1).max(200).optional(),
    keepAudio: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });

const shortText = (max: number) => z.string().max(max);
export const momSchema = z.strictObject({
  status: z.enum(['draft', 'saved']),
  title: z.string().trim().min(1).max(200),
  dateTime: z.iso.datetime({ offset: true }).optional(),
  participants: z.array(shortText(120)).max(100),
  topics: z.array(shortText(500)).max(100),
  decisions: z.array(shortText(1000)).max(100),
  actionItems: z
    .array(
      z.strictObject({
        text: z.string().trim().min(1).max(500),
        owner: z.string().max(120).nullable().optional(),
        dueDate: z.iso.date().nullable().optional(),
      }),
    )
    .max(100),
  openIssues: z.array(shortText(1000)).max(100),
  language: z.enum(['ar', 'en']),
  savedAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type MomInput = z.infer<typeof momSchema>;

export const tasksFromMomSchema = z.strictObject({
  actionItemIndexes: z.array(z.number().int().min(0).max(99)).min(1).max(100),
});
