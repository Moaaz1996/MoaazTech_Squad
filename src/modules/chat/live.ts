import { logger } from '@/lib/logger';

/**
 * Live reply events (ADR-017): `thread:{threadId}` topic, events `message.delta` {messageId, agentId, text},
 * `message.completed` {messageId, status}, `turn.status` {turnId, status} and `message.knowledge` {messageId}
 * (CR-009: the knowledge card under a reply appeared or changed, RULE-078). Publishing is best effort: a
 * failed publish never fails a reply; the browser also reloads messages from API-040.
 */
export type LiveEvent = 'message.delta' | 'message.completed' | 'turn.status' | 'message.knowledge';

export interface LivePublisher {
  publish(threadId: string, event: LiveEvent, payload: Record<string, unknown>): Promise<void>;
  /**
   * CR-016 (DEF-038, FR-113): `notification.created` on `notifications:{accountId}:{userId}` (CR-020 C2b: alerts belong to one member; ADR-017, API-044). The payload
   * carries ids only, never text. Optional so older fakes keep working; best effort like `publish`.
   */
  publishNotification?(
    to: { accountId: string; userId: string },
    payload: { notificationId: string; type: string },
  ): Promise<void>;
}

export const noopPublisher: LivePublisher = {
  async publish() {},
};

/** Supabase Realtime Broadcast over its REST endpoint, private channel, server key. */
export class SupabaseBroadcastPublisher implements LivePublisher {
  constructor(
    private readonly deps: { url: string; secretKey: string; fetch: typeof fetch; timeoutMs?: number },
  ) {}

  publish(threadId: string, event: LiveEvent, payload: Record<string, unknown>): Promise<void> {
    return this.send(`thread:${threadId}`, event, payload);
  }

  publishNotification(
    to: { accountId: string; userId: string },
    payload: { notificationId: string; type: string },
  ): Promise<void> {
    return this.send(`notifications:${to.accountId}:${to.userId}`, 'notification.created', payload);
  }

  private async send(topicName: string, event: string, payload: Record<string, unknown>): Promise<void> {
    const topic = encodeURIComponent(topicName);
    const url = `${this.deps.url.replace(/\/+$/, '')}/realtime/v1/api/broadcast/${topic}/events/${encodeURIComponent(event)}?private=true`;
    try {
      const res = await this.deps.fetch(url, {
        method: 'POST',
        headers: {
          apikey: this.deps.secretKey,
          authorization: `Bearer ${this.deps.secretKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(this.deps.timeoutMs ?? 3_000),
        cache: 'no-store',
      });
      if (!res.ok) logger.warn({ event: 'realtime.publish_failed', status: res.status, liveEvent: event });
    } catch {
      logger.warn({ event: 'realtime.publish_failed', liveEvent: event });
    }
  }
}
