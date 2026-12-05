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
}

export const noopPublisher: LivePublisher = {
  async publish() {},
};

/** Supabase Realtime Broadcast over its REST endpoint, private channel, server key. */
export class SupabaseBroadcastPublisher implements LivePublisher {
  constructor(
    private readonly deps: { url: string; secretKey: string; fetch: typeof fetch; timeoutMs?: number },
  ) {}

  async publish(threadId: string, event: LiveEvent, payload: Record<string, unknown>): Promise<void> {
    const topic = encodeURIComponent(`thread:${threadId}`);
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
