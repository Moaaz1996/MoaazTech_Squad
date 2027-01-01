import { currentAccountContext, withAccountContext } from '@/lib/db/context';
import type { Db, GlobalDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { messagesFor } from '@/lib/i18n/messages';
import type { JobQueue } from '@/lib/jobs';
import { logger } from '@/lib/logger';
import { decodeCursor, encodeCursor, pagingOf, refuseBoth, type Paging } from '@/lib/pagination';
import type { Clock } from '@/lib/time/clock';
import { workspacePath } from '@/lib/workspace-path';

import * as repo from './repo';
import type { Channel, EmailEvent, ExternalChannel, NotificationType } from './schemas';

/**
 * NotificationService (ADR-015, US-039, US-040): every notification is stored in-app (always on, RULE-038)
 * and delivered on the external channels the owner chose for its type, one `notification.deliver` job per
 * channel. RULE-044: up to 3 retries within 15 minutes (the job policy), then fallback to e-mail (when e-mail
 * is not the failing channel) and the failure is shown in the notification centre. RULE-046: e-mail only to
 * the owner's verified address; a bounce raises an in-app alert. Texts follow the report language (RULE-055).
 */

export type TemplateKey = keyof ReturnType<typeof messagesFor>['notificationTemplates'];

export interface NotifyInput {
  accountId: string;
  type: NotificationType;
  template: TemplateKey;
  /** Values for `{name}` placeholders in the template. */
  params?: Record<string, string | number>;
  /** Replaces the template body (e.g. the thread title of a purge notice). Shown in-app only. */
  body?: string | null;
  /** App path, e.g. /chat/<id>; made absolute for e-mail. */
  link?: string | null;
  source?: { type: string; id: string };
  /** Same key → the notification is created once (budget threshold, bounce, connection problem …). */
  dedupeKey?: string;
  /** External channels chosen for this item instead of the type's preferences (a reminder's own channels). */
  channels?: ExternalChannel[];
  /** Channels used whatever the preferences (the lockout alert is always e-mailed, RULE-066). */
  forceChannels?: ExternalChannel[];
  /** Channels never used for this notification (a bounce alert is not e-mailed to the bouncing address). */
  excludeChannels?: ExternalChannel[];
}

export type Notify = (input: NotifyInput, tx?: Db) => Promise<string | null>;

/**
 * What a channel adapter receives (ADR-015). E-mails carry the title and a link only (ADR-011); Telegram also
 * shows the in-app body (the owner chose Telegram for this content, FR-045) and adds buttons by source.
 */
export interface RenderedNotification {
  accountId: string;
  notificationId: string;
  deliveryId: string;
  type: NotificationType;
  title: string;
  /** In-app body (reminder text, report summary, tracking report …). Not used by the e-mail adapter. */
  body: string | null;
  /** What the notification is about (reminder, daily_report, task_run …). */
  source: { type: string; id: string } | null;
  /** Absolute link into the app, if any. */
  link: string | null;
  language: 'ar' | 'en';
  /** Short footer text in the notification language. */
  footer: string;
  /** "Open in the app" label. */
  openLabel: string;
}

export type SendResult =
  | { status: 'ok'; providerMessageId?: string }
  | { status: 'retryable'; code: string; retryAfterMs?: number }
  | { status: 'permanent'; code: string };

export interface ChannelAdapter {
  channel: ExternalChannel;
  capabilities: { maxTextLength: number; supportsButtons: boolean };
  send(message: RenderedNotification, to: { email: string | null }): Promise<SendResult>;
}

export interface NotificationApi {
  id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
  deliveries: {
    channel: Channel;
    status: repo.DeliveryStatus;
    attempts: number;
    lastErrorCode: string | null;
  }[];
}

export interface NotificationDeps {
  db: Db;
  /** Login-level connection: the e-mail provider webhook finds the delivery's account first (US-119, C1). */
  globalDb: GlobalDb;
  clock: Clock;
  jobs: JobQueue;
  adapters: Partial<Record<ExternalChannel, ChannelAdapter>>;
  /** Public base URL (links in e-mails). */
  appUrl?: string;
  /** CR-028: the same of the admin portal, for the workspace of the platform owner. */
  portalUrl?: string;
  /** CR-016 (FR-113): tells open pages a notification was created (Realtime Broadcast, best effort). */
  live?: {
    publishNotification?(
      to: { accountId: string; userId: string },
      payload: { notificationId: string; type: string },
    ): Promise<void>;
  };
}

/** RULE-072: notification history is kept 90 days. */
export const NOTIFICATION_RETENTION_DAYS = 90;
const DAY_MS = 86_400_000;

/** Outcome of one delivery attempt, for the job handler (RULE-044). */
export type AttemptOutcome =
  | { status: 'done' }
  | { status: 'retry'; code: string; retryAfterMs?: number }
  | { status: 'gave_up'; code: string };

export function fillTemplate(text: string, params: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    params[name] === undefined ? match : String(params[name]),
  );
}

function clip(text: string, max: number): string {
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max - 1).join('')}…`;
}

export class NotificationService {
  constructor(private readonly deps: NotificationDeps) {}

  private since(): Date {
    return new Date(this.deps.clock.now().getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS);
  }

  /**
   * Creates the notification (in-app) and its external deliveries. Inside a caller's transaction (`tx`) the
   * delivery jobs are only queued (the tick sends them within 15 s); otherwise they start at once.
   * Returns the notification id, or null when the dedupe key was already used.
   */
  notify: Notify = async (input, tx) => {
    const { clock, jobs } = this.deps;
    const db = tx ?? this.deps.db;
    const now = clock.now();
    const who = await repo.recipient(db, input.accountId);
    if (!who) return null;
    const template = messagesFor(who.language).notificationTemplates[input.template];
    const id = await repo.insertNotification(db, {
      accountId: input.accountId,
      type: input.type,
      title: clip(fillTemplate(template.title, input.params), 200),
      body: input.body === undefined ? fillTemplate(template.body, input.params) : input.body,
      link: input.link ?? null,
      sourceType: input.source?.type ?? null,
      sourceId: input.source?.id ?? null,
      dedupeKey: input.dedupeKey ?? null,
      now,
    });
    if (!id) return null;
    // In-app is always on and always delivered (RULE-038, EC-060).
    await repo.insertDelivery(db, {
      accountId: input.accountId,
      notificationId: id,
      channel: 'in_app',
      status: 'sent',
      attempts: 1,
      now,
    });
    const chosen = new Set([
      ...(input.channels ?? (await repo.enabledChannels(db, input.accountId, input.type))),
      ...(input.forceChannels ?? []),
    ]);
    for (const channel of input.excludeChannels ?? []) chosen.delete(channel);
    const started: string[] = [];
    for (const channel of [...chosen].sort()) {
      if (channel === 'telegram' && !who.telegramLinked) continue; // nothing to send to
      if (channel === 'teams' && !who.teamsLinked) continue;
      if (channel === 'email' && !who.emailVerified) {
        // RULE-046: no e-mail until the address is verified; the reason is visible in the centre.
        await repo.insertDelivery(db, {
          accountId: input.accountId,
          notificationId: id,
          channel,
          status: 'failed',
          errorCode: 'EMAIL_NOT_VERIFIED',
          now,
        });
        continue;
      }
      const deliveryId = await repo.insertDelivery(db, {
        accountId: input.accountId,
        notificationId: id,
        channel,
        status: 'pending',
        now,
      });
      if (!deliveryId) continue;
      const jobId = await jobs.enqueue(db, {
        accountId: input.accountId,
        kind: 'notification.deliver',
        payload: { deliveryId },
        dedupeKey: `deliver:${deliveryId}`,
      });
      if (jobId) started.push(jobId);
    }
    if (!tx) for (const jobId of started) jobs.start(jobId);
    logger.info({ event: 'notifications.created', notificationId: id, type: input.type });
    this.announce(input.accountId, id, input.type, Boolean(tx));
    return id;
  };

  /**
   * FR-113: `notification.created` on `notifications:<account>:<user>` so an open page refreshes its number and list.
   * Never fails the notification. Inside a caller's transaction the row is not visible yet, so the event is sent a
   * moment later; if that is missed the page's 60-second refresh (EC-108) catches up.
   */
  private announce(accountId: string, notificationId: string, type: string, inTransaction: boolean): void {
    const publish = this.deps.live?.publishNotification?.bind(this.deps.live);
    // CR-020 C2b: the alert belongs to the member of this context, and so does its topic.
    const userId = currentAccountContext()?.userId;
    if (!publish || !userId) return;
    const send = () => void publish({ accountId, userId }, { notificationId, type }).catch(() => undefined);
    if (inTransaction) setTimeout(send, 1_500).unref?.();
    else send();
  }

  /**
   * One delivery attempt (job `notification.deliver`). `attempt` is 1-based; on the last attempt a retryable
   * failure gives up. Giving up falls back to e-mail (RULE-044) and marks the failure for the centre.
   */
  async attemptDelivery(
    accountId: string,
    deliveryId: string,
    attempt: number,
    lastAttempt: boolean,
  ): Promise<AttemptOutcome> {
    const { db, clock } = this.deps;
    const delivery = await repo.findDelivery(db, accountId, deliveryId);
    if (!delivery || !['pending', 'retrying'].includes(delivery.status)) return { status: 'done' };
    const who = await repo.recipient(db, accountId);
    const adapter = this.deps.adapters[delivery.channel as ExternalChannel];
    let result: SendResult;
    if (!who || (delivery.channel === 'email' && !who.emailVerified)) {
      result = { status: 'permanent', code: 'EMAIL_NOT_VERIFIED' };
    } else if (!adapter) {
      result = { status: 'permanent', code: 'CHANNEL_NOT_LINKED' };
    } else {
      result = await adapter
        .send(this.render(delivery, who), { email: who.email })
        .catch((): SendResult => ({ status: 'retryable', code: 'DELIVERY_FAILED' }));
    }
    const now = clock.now();
    if (result.status === 'ok') {
      await repo.updateDelivery(db, accountId, deliveryId, {
        status: 'sent',
        attempts: attempt,
        providerMessageId: result.providerMessageId ?? null,
        now,
      });
      return { status: 'done' };
    }
    if (result.status === 'retryable' && !lastAttempt) {
      await repo.updateDelivery(db, accountId, deliveryId, {
        status: 'retrying',
        attempts: attempt,
        errorCode: result.code,
        now,
      });
      return { status: 'retry', code: result.code, retryAfterMs: result.retryAfterMs };
    }
    await this.giveUp(delivery, attempt, result.code);
    return { status: 'gave_up', code: result.code };
  }

  /** RULE-044 / EC-013: the channel failed for good; in-app already has it, e-mail is the fallback. */
  private async giveUp(delivery: repo.DeliveryRow, attempt: number, code: string): Promise<void> {
    const { db, clock, jobs } = this.deps;
    const now = clock.now();
    let fallbackJob: string | null = null;
    if (delivery.channel !== 'email') {
      const who = await repo.recipient(db, delivery.account_id);
      if (who?.emailVerified) {
        const fallbackId = await repo.insertDelivery(db, {
          accountId: delivery.account_id,
          notificationId: delivery.notification_id,
          channel: 'email',
          status: 'pending',
          now,
        });
        if (fallbackId) {
          fallbackJob = await jobs.enqueue(db, {
            accountId: delivery.account_id,
            kind: 'notification.deliver',
            payload: { deliveryId: fallbackId },
            dedupeKey: `deliver:${fallbackId}`,
          });
        }
      }
    }
    await repo.updateDelivery(db, delivery.account_id, delivery.id, {
      status: fallbackJob ? 'fallback_used' : 'failed',
      attempts: Math.max(attempt, 1),
      errorCode: code === 'EMAIL_NOT_VERIFIED' || code === 'CHANNEL_NOT_LINKED' ? code : 'DELIVERY_FAILED',
      now,
    });
    logger.warn({
      event: 'notifications.delivery_failed',
      deliveryId: delivery.id,
      channel: delivery.channel,
    });
    if (fallbackJob) jobs.start(fallbackJob);
  }

  private render(
    delivery: repo.DeliveryRow & { notification: repo.NotificationRow },
    { language, workspace }: Pick<repo.Recipient, 'language' | 'workspace'>,
  ): RenderedNotification {
    const t = messagesFor(language).notificationTemplates;
    const base = ((workspace ? this.deps.portalUrl : this.deps.appUrl) ?? '').replace(/\/+$/, '');
    const n = delivery.notification;
    const path = n.link ?? '/notifications';
    return {
      accountId: delivery.account_id,
      notificationId: n.id,
      deliveryId: delivery.id,
      type: n.type,
      title: n.title,
      body: n.body,
      source: n.source_type && n.source_id ? { type: n.source_type, id: n.source_id } : null,
      link: base ? `${base}/${language}${workspace ? workspacePath(path) : path}` : null,
      language,
      footer: t.emailFooter.body,
      openLabel: t.emailFooter.title,
    };
  }

  // --- E-mail provider events (API-101) --------------------------------------------------------------------

  /** EC-055: a bounced (or complained) notification e-mail → delivery failed + in-app alert to fix the address. */
  async handleEmailEvent(event: EmailEvent): Promise<void> {
    if (event.type !== 'email.bounced' && event.type !== 'email.complained') return;
    const providerId = event.data.email_id;
    if (!providerId) return;
    const delivery = await repo.deliveryByProviderId(this.deps.globalDb, providerId);
    if (!delivery) return;
    const context = { accountId: delivery.account_id, userId: delivery.user_id, actor: 'channel' as const };
    await withAccountContext(context, async () => {
      await repo.updateDelivery(this.deps.db, delivery.account_id, delivery.delivery_id, {
        status: 'failed',
        errorCode: 'EMAIL_BOUNCED',
        now: this.deps.clock.now(),
      });
      await this.notify({
        accountId: delivery.account_id,
        type: 'system_alert',
        template: 'emailBounced',
        link: '/settings',
        dedupeKey: `email_bounced:${delivery.delivery_id}`,
        excludeChannels: ['email'],
      });
    });
  }

  // --- Notification centre (API-094..096) ------------------------------------------------------------------

  async list(
    accountId: string,
    query: { unread?: 'true' | 'false'; cursor?: string; page?: number; limit: number },
  ): Promise<{ items: NotificationApi[]; nextCursor: string | null; paging?: Paging }> {
    refuseBoth(query);
    let after: { at: string; id: string } | null = null;
    if (query.cursor !== undefined) {
      const { at, id } = decodeCursor(query.cursor);
      if (typeof at !== 'string' || typeof id !== 'string' || Number.isNaN(Date.parse(at))) {
        throw new AppError('VALIDATION_FAILED', {
          fieldErrors: [{ field: 'cursor', message: 'Invalid cursor.' }],
        });
      }
      after = { at, id };
    }
    const search = { accountId, unread: query.unread === 'true', since: this.since() };
    const paging =
      query.page === undefined
        ? undefined
        : pagingOf(query.page, query.limit, await repo.countNotifications(this.deps.db, search));
    const rows = await repo.listNotifications(this.deps.db, {
      ...search,
      after,
      limit: query.limit + 1,
      offset: paging ? (paging.page - 1) * query.limit : 0,
    });
    const items = rows.slice(0, query.limit).map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      body: r.body,
      link: r.link,
      readAt: r.read_at ? new Date(r.read_at).toISOString() : null,
      createdAt: new Date(r.created_at).toISOString(),
      deliveries: (r.deliveries as unknown as Record<string, unknown>[]).map((d) => ({
        channel: d.channel as Channel,
        status: d.status as repo.DeliveryStatus,
        attempts: Number(d.attempts),
        lastErrorCode: (d.last_error_code as string | null) ?? null,
      })),
    }));
    const last = rows.length > query.limit ? items[query.limit - 1] : undefined;
    return {
      items,
      nextCursor: last ? encodeCursor({ at: last.createdAt, id: last.id }) : null,
      ...(paging && { paging }),
    };
  }

  /** For the preferences screen: can e-mail and Telegram be used now (RULE-046, RULE-038)? */
  async channelStatus(
    accountId: string,
  ): Promise<{ emailVerified: boolean; telegramLinked: boolean; teamsLinked: boolean }> {
    const who = await repo.recipient(this.deps.db, accountId);
    return {
      emailVerified: who?.emailVerified ?? false,
      telegramLinked: who?.telegramLinked ?? false,
      teamsLinked: who?.teamsLinked ?? false,
    };
  }

  unreadCount(accountId: string): Promise<number> {
    return repo.unreadCount(this.deps.db, accountId, this.since());
  }

  async markRead(accountId: string, id: string): Promise<void> {
    if (!(await repo.markRead(this.deps.db, accountId, id, this.deps.clock.now()))) {
      throw new AppError('NOT_FOUND');
    }
  }

  async markAllRead(accountId: string): Promise<void> {
    await repo.markAllRead(this.deps.db, accountId, this.deps.clock.now());
  }

  /** RULE-072 (TC-191): history older than 90 days is deleted; what it was about is unchanged. */
  purgeOld(accountId: string): Promise<number> {
    return repo.purgeOld(this.deps.db, accountId, this.since());
  }
}
