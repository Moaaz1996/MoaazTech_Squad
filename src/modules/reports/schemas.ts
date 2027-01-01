import { z } from 'zod';

import { pageNumberSchema } from '@/lib/pagination';

/** API-060 query and the `report.daily` job payload. */
export const listReportsQuerySchema = z.strictObject({
  cursor: z.string().optional(),
  page: pageNumberSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const reportIdSchema = z.uuid();

/** RULE-194: at most this many reports in one PDF; RULE-195: and in one delete. */
export const MAX_EXPORT_REPORTS = 31;
export const MAX_TRASH_REPORTS = 50;

const reportIds = (max: number) => z.array(z.uuid()).min(1).max(max);

/** API-282: `ids` separated by commas. */
export const exportReportsQuerySchema = z.strictObject({
  ids: z
    .string()
    .transform((v) => v.split(','))
    .pipe(reportIds(MAX_EXPORT_REPORTS)),
});

/** API-283. */
export const trashReportsSchema = z.strictObject({ ids: reportIds(MAX_TRASH_REPORTS) });

export const reportJobPayloadSchema = z.object({
  kind: z.enum(['scheduled', 'on_demand']),
  /** The owner's local date of a scheduled report (RULE-021: one per local date). */
  localDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/u)
    .optional(),
  /** US-043: "send today's report" on Telegram delivers it in Telegram whatever the preferences. */
  channel: z.enum(['telegram', 'teams']).optional(),
});

/** What the light model returns for a day with chat activity (RULE-022, RULE-053). */
export const reportAiSchema = z.object({
  threads: z
    .array(
      z.object({
        n: z.number().int().min(1),
        bullets: z.array(z.string().min(1).max(600)).max(6),
      }),
    )
    .max(60)
    .default([]),
  proposals: z
    .array(
      z.object({
        text: z.string().min(1).max(2000),
        n: z.number().int().min(1).nullish(),
        agent: z.string().max(100).nullish(),
      }),
    )
    .max(40)
    .default([]),
});

export type ListReportsQuery = z.infer<typeof listReportsQuerySchema>;
export type ReportJobPayload = z.infer<typeof reportJobPayloadSchema>;
export type ReportAi = z.infer<typeof reportAiSchema>;
