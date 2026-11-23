export {
  NOTIFICATION_RETENTION_DAYS,
  NotificationService,
  type AttemptOutcome,
  type ChannelAdapter,
  type NotificationApi,
  type NotificationDeps,
  type Notify,
  type NotifyInput,
  type RenderedNotification,
  type SendResult,
  type TemplateKey,
} from './service';
export {
  CHANNELS,
  NOTIFICATION_TYPES,
  emailEventSchema,
  listNotificationsQuerySchema,
  notificationIdSchema,
  type Channel,
  type EmailEvent,
  type ExternalChannel,
  type NotificationType,
} from './schemas';
