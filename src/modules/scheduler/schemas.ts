import { z } from 'zod';

/** API-063..067 bodies and queries (openapi.yaml ScheduledTask, CreateScheduledTaskRequest, TaskRun). */
export const FREQUENCIES = ['daily', 'weekly', 'monthly'] as const;
export const TASK_CHANNELS = ['in_app', 'email', 'telegram'] as const;

/** RULE-026: at most 20 active tasks per account. */
export const MAX_ACTIVE_TASKS = 20;
export const MAX_TOPIC_CHARS = 300;

const topic = z
  .string()
  .trim()
  .min(1)
  .refine((v) => Array.from(v).length <= MAX_TOPIC_CHARS, {
    message: `At most ${MAX_TOPIC_CHARS} characters.`,
  });
const localTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, { message: 'Use HH:mm (24-hour).' });
const weekdays = z.array(z.number().int().min(0).max(6)).max(7);
/** 1–31 is accepted by the schema; 29–31 are refused by RULE-026 with SCHEDULE_INVALID (TC-094). */
const monthDay = z.number().int().min(1).max(31);
const channels = z.array(z.enum(TASK_CHANNELS)).max(3);

export const createScheduledTaskSchema = z.strictObject({
  agentId: z.uuid(),
  topic,
  frequency: z.enum(FREQUENCIES),
  localTime,
  weekdays: weekdays.min(1).optional(),
  monthDay: monthDay.optional(),
  channels,
  sourceMessageId: z.uuid().optional(),
});

export const updateScheduledTaskSchema = z
  .strictObject({
    topic: topic.optional(),
    frequency: z.enum(FREQUENCIES).optional(),
    localTime: localTime.optional(),
    weekdays: weekdays.optional(),
    monthDay: monthDay.optional(),
    channels: channels.optional(),
    status: z.enum(['active', 'paused']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });

export const listTaskRunsQuerySchema = z.strictObject({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const taskIdSchema = z.uuid();

/** Job `scheduled_task.run` payload (ids and the planned run only). */
export const taskRunPayloadSchema = z.object({
  taskId: z.uuid(),
  scheduledFor: z.iso.datetime({ offset: true }),
  localDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),
});

export type CreateScheduledTaskInput = z.infer<typeof createScheduledTaskSchema>;
export type UpdateScheduledTaskInput = z.infer<typeof updateScheduledTaskSchema>;
export type ListTaskRunsQuery = z.infer<typeof listTaskRunsQuerySchema>;
export type TaskRunPayload = z.infer<typeof taskRunPayloadSchema>;
