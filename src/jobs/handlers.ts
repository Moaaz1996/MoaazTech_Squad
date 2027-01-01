import { z } from 'zod';

import type { AuthService } from '@/modules/auth';
import type { ChatService, TurnEngine } from '@/modules/chat';
import type { ChannelService } from '@/modules/channels';
import type { CoordinatorService } from '@/modules/coordinator';
import type { DocumentService } from '@/modules/documents';
import { ChatCheckRetry, FROM_DOCUMENT_ATTEMPTS, type KbService } from '@/modules/kb';
import { LearnRetry, type MemoryService } from '@/modules/memory';
import { RetryLater, type MeetingService } from '@/modules/meetings';
import type { NotificationService } from '@/modules/notifications';
import type { DataRightsService, RetentionService } from '@/modules/privacy';
import { ReportRetry, reportJobPayloadSchema, type ReportService } from '@/modules/reports';
import { taskRunPayloadSchema, type SchedulerService } from '@/modules/scheduler';

import { PermanentJobError, RetryableJobError, type JobHandlers, type JobRunContext } from './runner';

/**
 * Job kinds and their retry policies (ADR-007). Payloads hold ids only and are validated here (Zod at every
 * boundary). Handlers are idempotent: a run that repeats (lock expired, tick and start racing) finds the work
 * already done and returns.
 */
export interface HandlerServices {
  auth: AuthService;
  notifications: NotificationService;
  engine: TurnEngine;
  chat: ChatService;
  documents: DocumentService;
  kb: KbService;
  memory: MemoryService;
  retention: RetentionService;
  coordinator: CoordinatorService;
  meetings: MeetingService;
  reports: ReportService;
  scheduler: SchedulerService;
  channels: ChannelService;
  teams: ChannelService;
  dataRights: DataRightsService;
  /** CR-020 C2b: an alert of a login without an account, by e-mail only. */
  loginAlert: (userId: string, template: 'lockout', key: string) => Promise<void>;
}

const MINUTE = 60_000;
/** RULE-028: a failed tracking run is retried 3 times, 10 minutes apart. */
export const TRACKING_RETRY_DELAYS_MS = [10 * MINUTE];
/** RULE-044: 3 retries within 15 minutes (1 + 4 + 9 = 14 minutes after the first failure). */
export const DELIVERY_RETRY_DELAYS_MS = [1 * MINUTE, 4 * MINUTE, 9 * MINUTE];

function payload<S extends z.ZodType>(schema: S, ctx: Pick<JobRunContext, 'payload'>): z.output<S> {
  const parsed = schema.safeParse(ctx.payload);
  if (!parsed.success) throw new PermanentJobError('INVALID_PAYLOAD');
  return parsed.data;
}

const deliverPayload = z.object({ deliveryId: z.uuid() });
const lockoutPayload = z.object({ userId: z.uuid() });
const revokePayload = z.object({
  userId: z.uuid(),
  challengeId: z.uuid(),
  event: z.enum(['password_changed', 'password_reset']),
});
const saveCheckPayload = z.object({ challengeId: z.uuid() });
const threadPayload = z.object({ threadId: z.uuid(), resumeTurnId: z.uuid().nullish() });
const documentPayload = z.object({ documentId: z.uuid() });
const replacePayload = z.object({ documentId: z.uuid(), replacesDocumentId: z.uuid() });
const copyPayload = z.object({ documentId: z.uuid(), sourceDocumentId: z.uuid() });
const kbPayload = z.object({
  documentId: z.uuid(),
  // Jobs queued before CR-009 carry the access they were started with; the file's current access applies now.
  scope: z.enum(['shared', 'agents']).optional(),
  agentIds: z.array(z.uuid()).max(20).optional(),
  validUntil: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  /** DEF-029: the first section this run indexes (0 for a new request; set by a hand-over). */
  fromSection: z.number().int().min(0).max(100_000).default(0),
});

const reminderPayload = z.object({
  reminderId: z.uuid(),
  stage: z.enum(['notice', 'due', 'resend']),
  dueAt: z.iso.datetime({ offset: true }),
  minutes: z.number().int().min(0).max(1440).optional(),
});
const lookPayload = z.object({ connectionId: z.uuid() });
const meetingPayload = z.object({ meetingId: z.uuid() });
/** CR-036: a job without a channel is from before Microsoft Teams. */
const chatChannel = z.enum(['telegram', 'teams']).default('telegram');
const inboundPayload = z.object({ inboundId: z.uuid(), channel: chatChannel });
const replyPayload = z.object({ messageId: z.uuid(), channel: chatChannel });
const turnPayload = z.object({ turnId: z.uuid() });
const cardPayload = z.object({ threadId: z.uuid(), messageId: z.uuid(), channel: chatChannel });
const exportPayload = z.object({ exportId: z.uuid() });
const deletionPayload = z.object({ deletionId: z.uuid() });
const chunkPayload = z.object({ meetingId: z.uuid(), seq: z.number().int().min(0).max(35) });

/** A busy speech or AI provider: the job is retried with its kind's delays. */
async function retryWhenBusy(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (error instanceof RetryLater) throw new RetryableJobError(error.code);
    throw error;
  }
}

export function createJobHandlers(services: HandlerServices): JobHandlers {
  const {
    auth,
    notifications,
    engine,
    chat,
    documents,
    kb,
    memory,
    retention,
    coordinator,
    meetings,
    reports,
    scheduler,
    channels,
    teams,
    dataRights,
  } = services;
  const service = (channel: 'telegram' | 'teams') => (channel === 'teams' ? teams : channels);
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

    // CR-017 EC-124 (RULE-092, RULE-095): kept only for jobs queued before CR-018 B3b; new attempts are finished by
    // `auth.password_save_check` (RULE-099). The step runs exactly once (`auth_challenge.completed_at`).
    'auth.revoke_sessions': {
      retryDelaysMs: [15_000, 30_000, MINUTE],
      async run(ctx) {
        const { userId, challengeId, event } = payload(revokePayload, ctx);
        await auth.finishPasswordChange({ challengeId, accountId: ctx.accountId, userId, kind: event }, null);
      },
      async runWithoutAccount(ctx) {
        const { userId, challengeId, event } = payload(revokePayload, ctx);
        await auth.finishPasswordChange({ challengeId, accountId: null, userId, kind: event }, null);
      },
    },

    // CR-018 RULE-099 (EC-164..EC-169, NFR-026): one background check of a pending password save. The check queues
    // its own next run while the identity provider gives no answer (every 30 s for 10 minutes, then every 2 minutes,
    // until the 24-hour deadline); the retries here only cover a failure of the app itself (database).
    'auth.password_save_check': {
      retryDelaysMs: [15_000, 30_000],
      async run(ctx) {
        const { challengeId } = payload(saveCheckPayload, ctx);
        await auth.checkPasswordSave(challengeId);
      },
      async runWithoutAccount(ctx) {
        await auth.checkPasswordSave(payload(saveCheckPayload, ctx).challengeId);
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
      async runWithoutAccount(ctx) {
        await services.loginAlert(payload(lockoutPayload, ctx).userId, 'lockout', `lockout:${ctx.jobId}`);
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

    // ENH-005: ends a replacement upload that did not finish (the old document stays), or finishes one that did.
    'document.replace': {
      retryDelaysMs: [MINUTE],
      async run(ctx) {
        const { documentId } = payload(replacePayload, ctx);
        await documents.endReplacement(ctx.accountId, documentId);
      },
    },

    // CR-009 migration (data-model.md §2.6 step 1): a per-conversation copy of a chat file gets its own objects.
    'document.copy_object': {
      retryDelaysMs: [MINUTE, 10 * MINUTE],
      async run(ctx) {
        const { documentId, sourceDocumentId } = payload(copyPayload, ctx);
        await documents.copyObject(ctx.accountId, documentId, sourceDocumentId);
      },
    },

    // DEF-029 (TD-016 pattern): sections are indexed until the run budget is used, then the rest is handed over
    // to a new job from the next section; a retry restarts from this run's `fromSection`.
    'kb.from_document': {
      retryDelaysMs: [30_000],
      async run(ctx) {
        const input = payload(kbPayload, ctx);
        const { nextSection } = await kb.runFromDocument(ctx.accountId, input, { deadline: ctx.deadline });
        if (nextSection !== null) {
          await ctx.followUp({
            accountId: ctx.accountId,
            kind: 'kb.from_document',
            payload: { ...input, fromSection: nextSection },
            maxAttempts: FROM_DOCUMENT_ATTEMPTS,
            // A repeated run (expired lock) hands over the same part only once.
            dedupeKey: `kb.from_document:${ctx.jobId}:${nextSection}`,
          });
        }
      },
    },

    // CR-009 (RULE-078, US-062): the owner's statements in a finished turn are checked against the knowledge of
    // the agents that replied; questions appear under their replies (and on Telegram after the reply). The light
    // model unavailable → one retry 30 s later, then the statements wait on Suggestions (EC-079).
    'kb.chat_check': {
      retryDelaysMs: [30_000],
      alertWhenDead: false,
      async run(ctx) {
        const { turnId } = payload(turnPayload, ctx);
        const turn = await chat.turnForCheck(ctx.accountId, turnId);
        if (!turn) return;
        let result;
        try {
          result = await kb.checkChat(ctx.accountId, turn, { lastAttempt: ctx.lastAttempt });
        } catch (error) {
          if (error instanceof ChatCheckRetry) throw new RetryableJobError(error.code);
          throw error;
        }
        for (const messageId of result.askedIn) {
          await chat.publishKnowledge(turn.threadId, messageId);
          if (turn.channel === 'web') continue;
          await ctx.followUp({
            accountId: ctx.accountId,
            kind: 'telegram.kb_question',
            payload: { threadId: turn.threadId, messageId, channel: turn.channel },
            dedupeKey: `tg_kbq:${messageId}`,
            maxAttempts: 8,
          });
        }
      },
    },

    // CR-032 (RULE-165, US-162): the lasting facts in the message are kept for the agents that answered. No light model → one
    // more try, then nothing is kept for this message (EC-335).
    'memory.learn': {
      retryDelaysMs: [30_000],
      alertWhenDead: false,
      async run(ctx) {
        const { turnId } = payload(turnPayload, ctx);
        const turn = await chat.turnForCheck(ctx.accountId, turnId);
        if (!turn) return;
        try {
          await memory.learn(ctx.accountId, turn);
        } catch (error) {
          if (error instanceof LearnRetry) throw new RetryableJobError(error.code);
          throw error;
        }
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
    // US-033 (RULE-030, RULE-031): advance notice, delivery at the due time, the single 1-hour re-send.
    'reminder.fire': {
      retryDelaysMs: [30_000, 2 * MINUTE],
      async run(ctx) {
        await coordinator.fireReminder(ctx.accountId, payload(reminderPayload, ctx));
      },
    },

    // CR-043 (RULE-190): what the person changed in Outlook or Google, and changes that could not be sent yet.
    'calendar.look': {
      retryDelaysMs: [],
      async run(ctx) {
        await coordinator.calendar.look(ctx.accountId, payload(lookPayload, ctx).connectionId);
      },
    },

    // EC-040: a recording with no chunk for 15 minutes is finished with what was uploaded.
    'meeting.idle_check': {
      retryDelaysMs: [MINUTE],
      async run(ctx) {
        await meetings.idleCheck(ctx.accountId, payload(meetingPayload, ctx).meetingId);
      },
    },
    // FR-039 / RULE-071: an uploaded file is checked and cut into 5-minute chunks; the last attempt fails the
    // meeting with a reason instead of leaving it `transcribing` (TD-051).
    'meeting.split': {
      retryDelaysMs: [30_000, 2 * MINUTE],
      async run(ctx) {
        await meetings.split(ctx.accountId, payload(meetingPayload, ctx).meetingId, ctx.lastAttempt);
      },
    },
    // ADR-008: one chunk to the speech provider; busy → retried up to 3 times, then the chunk is failed.
    'meeting.transcribe_chunk': {
      retryDelaysMs: [30_000, 2 * MINUTE, 5 * MINUTE],
      async run(ctx) {
        const { meetingId, seq } = payload(chunkPayload, ctx);
        await retryWhenBusy(() => meetings.transcribeChunk(ctx.accountId, meetingId, seq, ctx.lastAttempt));
      },
    },
    // US-036 / US-037: transcript, summary (light model) and MoM draft once every chunk is done.
    'meeting.finalize': {
      retryDelaysMs: [MINUTE, 5 * MINUTE, 15 * MINUTE],
      async run(ctx) {
        const { meetingId } = payload(meetingPayload, ctx);
        await retryWhenBusy(() => meetings.finalize(ctx.accountId, meetingId, ctx.lastAttempt));
      },
    },

    // US-026 (RULE-021..RULE-023): the daily report; a summary the AI could not write is tried again, and the
    // last attempt sends the report with lists only.
    'report.daily': {
      retryDelaysMs: [5 * MINUTE, 15 * MINUTE],
      async run(ctx) {
        try {
          await reports.generate(ctx.accountId, payload(reportJobPayloadSchema, ctx), ctx.lastAttempt);
        } catch (error) {
          if (error instanceof ReportRetry) throw new RetryableJobError(error.code);
          throw error;
        }
      },
    },
    // US-029 / US-031 (RULE-028, RULE-029): one tracking run; after the last retry the owner gets the alert
    // with the reason (the scheduler sends it), so the runner does not alert again.
    'scheduled_task.run': {
      retryDelaysMs: TRACKING_RETRY_DELAYS_MS,
      alertWhenDead: false,
      async run(ctx) {
        const outcome = await scheduler.runTask(ctx.accountId, payload(taskRunPayloadSchema, ctx), {
          attempt: ctx.attempt,
          lastAttempt: ctx.lastAttempt,
        });
        if (outcome.status === 'retry') throw new RetryableJobError(outcome.code);
      },
    },

    // US-043 / ADR-012: a message or button press from the linked Telegram chat (taken once, never repeated).
    'telegram.inbound': {
      retryDelaysMs: [30_000],
      alertWhenDead: false,
      async run(ctx) {
        const { inboundId, channel } = payload(inboundPayload, ctx);
        await service(channel).processInbound(ctx.accountId, inboundId);
      },
    },
    // US-043 / US-045: an agent reply delivered to Telegram, with the RULE-044 retry delays; after the last
    // attempt the owner is told in-app that the answer is in the web thread.
    'telegram.reply': {
      retryDelaysMs: DELIVERY_RETRY_DELAYS_MS,
      alertWhenDead: false,
      async run(ctx) {
        const { messageId, channel } = payload(replyPayload, ctx);
        const result = await service(channel).deliverReply(ctx.accountId, messageId);
        if (result.status === 'ok') return;
        if (result.status === 'retryable' && !ctx.lastAttempt) {
          throw new RetryableJobError(result.code, result.retryAfterMs);
        }
        await service(channel).replyUndelivered(ctx.accountId, messageId);
        throw new PermanentJobError(result.code);
      },
    },

    // CR-009 (RULE-078, ADR-012 amendment): the knowledge card of a reply, sent once the reply was delivered.
    'telegram.kb_question': {
      retryDelaysMs: [30_000, MINUTE, 4 * MINUTE, 9 * MINUTE],
      alertWhenDead: false, // the questions stay on the web card and the Suggestions tab
      async run(ctx) {
        const { threadId, messageId, channel } = payload(cardPayload, ctx);
        const result = await service(channel).sendKnowledgeCard(ctx.accountId, threadId, messageId);
        if (result.status === 'ok') return;
        if (result.status === 'retryable') throw new RetryableJobError(result.code, result.retryAfterMs);
        throw new PermanentJobError(result.code);
      },
    },

    // US-055 (RULE-063): the export is built at once, retried on storage errors, failed with an alert at the end.
    'privacy.export': {
      retryDelaysMs: [MINUTE, 10 * MINUTE, 60 * MINUTE],
      alertWhenDead: false,
      async run(ctx) {
        const { exportId } = payload(exportPayload, ctx);
        await dataRights.buildExport(ctx.accountId, exportId, ctx.lastAttempt);
      },
    },

    // US-056 (RULE-062): stored objects are deleted after the rows; retried while storage fails (10 attempts).
    'privacy.delete_everything': {
      retryDelaysMs: [MINUTE, 5 * MINUTE, 30 * MINUTE],
      async run(ctx) {
        const { deletionId } = payload(deletionPayload, ctx);
        await dataRights.finishDeletion(ctx.accountId, deletionId, ctx.lastAttempt);
      },
    },

    'maintenance.hourly': {
      retryDelaysMs: [5 * MINUTE],
      async run(ctx) {
        const { failed } = await retention.hourly(ctx.accountId);
        // CR-018 EC-169: a pending password save whose check was lost (a dead job) gets a new check.
        await auth.resumePendingPasswordSaves(ctx.accountId);
        if (failed.length > 0) throw new RetryableJobError('RETENTION_STEP_FAILED');
      },
    },
  };
}
