import { z } from 'zod';

/** API-068..082 request schemas (openapi.yaml `coordinator` tag). */
export const REMINDER_STATUSES = ['scheduled', 'delivered', 'done', 'cancelled'] as const;
export const ADVANCE_NOTICES = [15, 60, 1440] as const;
export const TASK_PRIORITIES = ['high', 'medium', 'low'] as const;
export const TASK_STATUSES = ['todo', 'in_progress', 'done'] as const;

const instant = z.iso.datetime({ offset: true });
const reminderText = z.string().trim().min(1).max(500);
const advanceNotices = z
  .array(z.union([z.literal(15), z.literal(60), z.literal(1440)]))
  .max(3)
  .refine((list) => new Set(list).size === list.length, { message: 'Each notice once.' });
const channels = z.array(z.enum(['in_app', 'email', 'telegram', 'teams'])).max(4);

export const idSchema = z.uuid();

const page = {
  cursor: z.string().max(500).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

export const listRemindersQuerySchema = z.strictObject({
  status: z.enum(REMINDER_STATUSES).optional(),
  ...page,
});

export const createReminderSchema = z.strictObject({
  text: reminderText,
  dueAt: instant,
  advanceNotices: advanceNotices.optional(),
  channels: channels.optional(),
  sourceMessageId: z.uuid().optional(),
});
export type CreateReminderInput = z.infer<typeof createReminderSchema>;

export const parseReminderSchema = z.strictObject({ text: reminderText });

export const updateReminderSchema = z
  .strictObject({
    text: reminderText.optional(),
    dueAt: instant.optional(),
    advanceNotices: advanceNotices.optional(),
    channels: channels.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });
export type UpdateReminderInput = z.infer<typeof updateReminderSchema>;

export const reminderActionSchema = z
  .strictObject({
    action: z.enum(['done', 'snooze']),
    snooze: z.enum(['10m', '1h', 'tomorrow_0900']).optional(),
  })
  .refine((v) => v.action !== 'snooze' || v.snooze !== undefined, {
    message: 'Choose how long to snooze.',
    path: ['snooze'],
  });
export type ReminderActionInput = z.infer<typeof reminderActionSchema>;

export const listTasksQuerySchema = z.strictObject({
  status: z.enum(TASK_STATUSES).optional(),
  overdue: z.enum(['true', 'false']).optional(),
  ...page,
});

const taskTitle = z.string().trim().min(1).max(300);
/** DEV-59 (b) / DEV-88: who owns the task ("Sara"); free text, 1–200 characters. */
const taskAssignee = z.string().trim().min(1).max(200);
export const createTaskSchema = z.strictObject({
  title: taskTitle,
  assignee: taskAssignee.nullable().optional(),
  dueAt: instant.optional(),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  status: z.enum(TASK_STATUSES).default('todo'),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z
  .strictObject({
    title: taskTitle.optional(),
    assignee: taskAssignee.nullable().optional(),
    dueAt: instant.nullable().optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

const noteBody = z
  .string()
  .max(20_000)
  .refine((v) => v.trim().length > 0, { message: 'Required.' });
export const listNotesQuerySchema = z.strictObject({ q: z.string().trim().max(200).optional(), ...page });
export const createNoteSchema = z.strictObject({
  body: noteBody,
  createdVia: z.enum(['web', 'voice']).default('web'),
});
export const updateNoteSchema = z.strictObject({ body: noteBody });
