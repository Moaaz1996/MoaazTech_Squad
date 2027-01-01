import { z } from 'zod';

import { pageNumberSchema } from '@/lib/pagination';

/** RULE-038: notification types and v1 channels (API-011/012, API-094). */
export const NOTIFICATION_TYPES = ['reminder', 'daily_report', 'scheduled_report', 'system_alert'] as const;
export const CHANNELS = ['in_app', 'email', 'telegram', 'teams'] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export type Channel = (typeof CHANNELS)[number];
export type ExternalChannel = Exclude<Channel, 'in_app'>;

/** API-094 query. */
export const listNotificationsQuerySchema = z.strictObject({
  unread: z.enum(['true', 'false']).optional(),
  cursor: z.string().optional(),
  page: pageNumberSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const notificationIdSchema = z.uuid();

/** API-101 body (EmailEvent): Resend webhook events. Unknown members are kept and ignored. */
export const emailEventSchema = z.looseObject({
  type: z.string().min(1).max(100),
  created_at: z.string().max(100).optional(),
  data: z.looseObject({ email_id: z.string().max(200).optional() }),
});
export type EmailEvent = z.infer<typeof emailEventSchema>;
