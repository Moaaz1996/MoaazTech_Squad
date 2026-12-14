/**
 * Live reply events in the browser (ADR-017, TD-017): Supabase Realtime Broadcast on the private topic
 * `thread:<id>`, authorised by the short-lived read-only token from API-044 (role `msq_realtime`; the
 * database policy decides which topics it may read). Framework-free so the same code is exercised against a
 * real Supabase stack in CI (tests/supabase). Callers keep polling API-040 as the fallback (ADR-017) and
 * report `failed` to switch back to fast polling.
 */
export type LiveEventName = 'message.delta' | 'message.completed' | 'turn.status' | 'notification.created';
export type LiveStatus = 'connecting' | 'live' | 'failed';

export interface LiveSubscription {
  close(): Promise<void>;
}

export interface SubscribeOptions {
  /** Supabase project URL (https://<ref>.supabase.co, or the local stack). */
  url: string;
  /** Publishable (anon) key: identifies the project only; access comes from the token. */
  apikey: string;
  topic: string;
  /** Returns a fresh API-044 token (called at start and before the token's 10 minutes run out). */
  token: () => Promise<string>;
  onEvent: (event: LiveEventName, payload: Record<string, unknown>) => void;
  onStatus: (status: LiveStatus, reason?: string) => void;
  /** Token refresh interval (ms); tokens live 10 minutes. */
  refreshMs?: number;
  /** Join timeout (ms). */
  timeoutMs?: number;
}

// `notification.created` is sent on `notifications:<account>` only (CR-016, FR-113); listening for it on a thread
// topic is harmless.
const EVENTS: LiveEventName[] = ['message.delta', 'message.completed', 'turn.status', 'notification.created'];

export async function subscribeLive(options: SubscribeOptions): Promise<LiveSubscription> {
  const { RealtimeClient } = await import('@supabase/realtime-js');
  const endpoint = `${options.url.replace(/\/+$/, '')}/realtime/v1`;
  const client = new RealtimeClient(endpoint, { params: { apikey: options.apikey } });
  let closed = false;
  options.onStatus('connecting');
  try {
    await client.setAuth(await options.token());
  } catch {
    options.onStatus('failed', 'token');
    client.disconnect();
    return { close: async () => undefined };
  }
  const channel = client.channel(options.topic, { config: { private: true } });
  for (const name of EVENTS) {
    channel.on('broadcast', { event: name }, (message: { payload?: unknown }) => {
      const payload = message.payload;
      if (payload && typeof payload === 'object') options.onEvent(name, payload as Record<string, unknown>);
    });
  }
  channel.subscribe((status, err) => {
    if (closed) return;
    if (status === 'SUBSCRIBED') options.onStatus('live');
    else options.onStatus('failed', err?.message ?? status);
  }, options.timeoutMs ?? 10_000);
  const refresh = setInterval(
    () => {
      void options
        .token()
        .then((token) => client.setAuth(token))
        .catch(() => options.onStatus('failed', 'token'));
    },
    options.refreshMs ?? 8 * 60_000,
  );
  return {
    async close() {
      closed = true;
      clearInterval(refresh);
      await client.removeChannel(channel).catch(() => undefined);
      client.disconnect();
    },
  };
}
