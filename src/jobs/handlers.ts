import { z } from 'zod';

import type { TurnEngine } from '@/modules/chat';
import type { DocumentService } from '@/modules/documents';
import type { KbService } from '@/modules/kb';
import type { NotificationService } from '@/modules/notifications';
import type { RetentionService } from '@/modules/privacy';

import { PermanentJobError, RetryableJobError, type JobHandlers, type JobRunContext } from './runner';

/**
 * Job kinds and their retry policies (ADR-007). Payloads hold ids only and are validated here (Zod at every
 * boundary). Handlers are idempotent: a run that repeats (lock expired, tick and start racing) finds the work
 * already done and returns.
 */
export interface HandlerServices {
  notifications: NotificationService;
  engine: TurnEngine;
  documents: DocumentService;
  kb: KbService;
  retention: RetentionService;
}

const MINUTE = 60_000;
/** RULE-044: 3 retries within 15 minutes (1 + 4 + 9 = 14 minutes after the first failure). */
export const DELIVERY_RETRY_DELAYS_MS = [1 * MINUTE, 4 * MINUTE, 9 * MINUTE];

function payload<S extends z.ZodType>(schema: S, ctx: JobRunContext): z.output<S> {
  const parsed = schema.safeParse(ctx.payload);
  if (!parsed.success) throw new PermanentJobError('INVALID_PAYLOAD');
  return parsed.data;
}

const deliverPayload = z.object({ deliveryId: z.uuid() });
const lockoutPayload = z.object({ userId: z.uuid() });
const threadPayload = z.object({ threadId: z.uuid(), resumeTurnId: z.uuid().nullish() });
const documentPayload = z.object({ documentId: z.uuid() });
const kbPayload = z.object({
  documentId: z.uuid(),
  scope: z.enum(['shared', 'agents']),
  agentIds: z.array(z.uuid()).max(20),
  validUntil: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

export function createJobHandlers(services: HandlerServices): JobHandlers {
  const { notifications, engine, documents, kb, retention } = services;
  return {
    'notification.deliver': {
      retryDelaysMs: DELIVERY_RETRY_DELAYS_MS,
      alertWhenDead: false, // a failed delivery falls back and shows in the centre (RULE-044)
      async run(ctx) {
        const { deliveryId } = payload(deliverPayload, ctx);
        const outcome = await notifications.attemptDelivery(
          ctx.accountId,
          deliveryId,
          ctx.attempt,
          ctx.lastAttempt,
        );
        if (outcome.status === 'retry') throw new RetryableJobError(outcome.code, outcome.retryAfterMs);
      },
    },

    // TD-010 / RULE-066: the lockout alert is always e-mailed (to the verified address) and shown in-app.
    'email.lockout': {
      retryDelaysMs: [MINUTE],
      async run(ctx) {
        payload(lockoutPayload, ctx);
        await notifications.notify({
          accountId: ctx.accountId,
          type: 'system_alert',
          template: 'lockout',
          forceChannels: ['email'],
          dedupeKey: `lockout:${ctx.jobId}`,
        });
      },
    },

    // TD-016: a turn runs until the run budget is used, then hands over to a new invocation.
    'chat.run_thread': {
      retryDelaysMs: [5_000, 30_000],
      async run(ctx) {
        const { threadId, resumeTurnId } = payload(threadPayload, ctx);
        const outcome = await engine.runThread(ctx.accountId, threadId, {
          resumeTurnId: resumeTurnId ?? undefined,
          deadline: ctx.deadline,
        });
        if (outcome.more) {
          await ctx.followUp({
            accountId: ctx.accountId,
            kind: 'chat.run_thread',
            payload: { threadId, resumeTurnId: outcome.resumeTurnId },
          });
        }
      },
    },

    // TD-022: extraction with retries on storage errors.
    'document.extract': {
      retryDelaysMs: [30_000, 2 * MINUTE],
      async run(ctx) {
        const { documentId } = payload(documentPayload, ctx);
        await documents.extract(ctx.accountId, documentId, ctx.lastAttempt);
      },
    },

    'kb.from_document': {
      retryDelaysMs: [30_000],
      async run(ctx) {
        await kb.runFromDocument(ctx.accountId, payload(kbPayload, ctx));
      },
    },

    // DEV-39 / TD-026: retention and housekeeping once a night (03:00 owner time), proposal expiry hourly.
    'maintenance.nightly': {
      retryDelaysMs: [10 * MINUTE],
      async run(ctx) {
        const { failed } = await retention.nightly(ctx.accountId);
        if (failed.length > 0) throw new RetryableJobError('RETENTION_STEP_FAILED');
      },
    },
    'maintenance.hourly': {
      retryDelaysMs: [5 * MINUTE],
      async run(ctx) {
        const { failed } = await retention.hourly(ctx.accountId);
        if (failed.length > 0) throw new RetryableJobError('RETENTION_STEP_FAILED');
      },
    },
  };
}
