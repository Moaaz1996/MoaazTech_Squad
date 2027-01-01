import { z } from 'zod';

/** API-068..078 request schemas (openapi.yaml `coordinator` tag). */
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
/** RULE-190: "Also add to my calendar"; null takes the event out of the calendar again. */
const calendar = z.uuid().nullable().optional();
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
  calendarConnectionId: calendar,
});
export type CreateReminderInput = z.infer<typeof createReminderSchema>;

export const parseReminderSchema = z.strictObject({
  text: reminderText,
  /** The box of My day (RULE-189): a text without a time is a task, also without an AI connection. */
  entry: z.boolean().optional(),
});

export const updateReminderSchema = z
  .strictObject({
    text: reminderText.optional(),
    dueAt: instant.optional(),
    advanceNotices: advanceNotices.optional(),
    channels: channels.optional(),
    calendarConnectionId: calendar,
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });
export type UpdateReminderInput = z.infer<typeof updateReminderSchema>;

export const reminderActionSchema = z
  .strictObject({
    /** `reopen`: not done after all, or a deleted reminder comes back (Undo, Restore). */
    action: z.enum(['done', 'snooze', 'reopen']),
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
const taskDetails = z.string().trim().min(1).max(20_000);
export const createTaskSchema = z.strictObject({
  title: taskTitle,
  details: taskDetails.nullable().optional(),
  assignee: taskAssignee.nullable().optional(),
  dueAt: instant.optional(),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  status: z.enum(TASK_STATUSES).default('todo'),
  createdVia: z.enum(['web', 'voice']).optional(),
  calendarConnectionId: calendar,
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = z
  .strictObject({
    title: taskTitle.optional(),
    details: taskDetails.nullable().optional(),
    assignee: taskAssignee.nullable().optional(),
    dueAt: instant.nullable().optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    calendarConnectionId: calendar,
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to change.' });
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

/** API-278: an entry whose event could not be saved or removed. */
export const entryRefSchema = z.strictObject({ kind: z.enum(['task', 'reminder']), id: z.uuid() });
/** API-280, API-281 (RULE-191): the cards of a conversation, and the calendar that a new entry also goes to. */
export const dayCardsQuerySchema = z.strictObject({ threadId: z.uuid() });
export const dayCardConfirmSchema = z.strictObject({ calendarConnectionId: z.uuid().optional() });
/** API-279: an event of a connected calendar that the person wants to change or delete. */
export const agendaEventSchema = z.strictObject({
  connectionId: z.uuid(),
  eventId: z.string().min(1).max(1000),
  action: z.enum(['change', 'delete']),
});
