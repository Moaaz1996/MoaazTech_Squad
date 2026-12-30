import { z } from 'zod';

/** API-060 query and the `report.daily` job payload. */
export const listReportsQuerySchema = z.strictObject({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const reportIdSchema = z.uuid();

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
