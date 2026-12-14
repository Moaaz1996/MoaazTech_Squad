import { describe, expect, it, vi } from 'vitest';

type Handler = (message: { payload?: unknown }) => void;

const state: {
  endpoint?: string;
  params?: unknown;
  auth: string[];
  handlers: Map<string, Handler>;
  subscribe?: (status: string, err?: Error) => void;
  topic?: string;
  config?: unknown;
  disconnected: boolean;
} = { auth: [], handlers: new Map(), disconnected: false };

vi.mock('@supabase/realtime-js', () => ({
  RealtimeClient: class {
    constructor(endpoint: string, options: { params: unknown }) {
      state.endpoint = endpoint;
      state.params = options.params;
    }
    async setAuth(token: string) {
      state.auth.push(token);
    }
    channel(topic: string, options: { config: unknown }) {
      state.topic = topic;
      state.config = options.config;
      const channel = {
        on(_type: string, filter: { event: string }, handler: Handler) {
          state.handlers.set(filter.event, handler);
          return channel;
        },
        subscribe(callback: (status: string, err?: Error) => void) {
          state.subscribe = callback;
          return channel;
        },
      };
      return channel;
    }
    async removeChannel() {}
    disconnect() {
      state.disconnected = true;
    }
  },
}));

const { subscribeLive } = await import('./realtime-client');

describe('US-013 TD-017 browser live replies (ADR-017)', () => {
  it('joins the private thread topic with the API-044 token and forwards Broadcast events', async () => {
    const events: [string, unknown][] = [];
    const statuses: string[] = [];
    const sub = await subscribeLive({
      url: 'https://project.supabase.example/',
      apikey: 'publishable-key',
      topic: 'thread:t1',
      token: async () => 'token-1',
      onEvent: (event, payload) => events.push([event, payload]),
      onStatus: (status) => statuses.push(status),
    });
    expect(state.endpoint).toBe('https://project.supabase.example/realtime/v1');
    expect(state.params).toEqual({ apikey: 'publishable-key' });
    expect(state.auth).toEqual(['token-1']);
    expect(state.topic).toBe('thread:t1');
    expect(state.config).toEqual({ private: true });
    state.subscribe!('SUBSCRIBED');
    state.handlers.get('message.delta')!({ payload: { messageId: 'm1', text: 'Hel' } });
    state.handlers.get('turn.status')!({ payload: { turnId: 'x', status: 'done' } });
    state.handlers.get('message.completed')!({}); // no payload: ignored
    expect(events).toEqual([
      ['message.delta', { messageId: 'm1', text: 'Hel' }],
      ['turn.status', { turnId: 'x', status: 'done' }],
    ]);
    state.subscribe!('CHANNEL_ERROR', new Error('Unauthorized'));
    expect(statuses).toEqual(['connecting', 'live', 'failed']);
    await sub.close();
    state.subscribe!('CLOSED'); // after close: not reported
    expect(statuses).toHaveLength(3);
    expect(state.disconnected).toBe(true);
  });

  it('FR-113 TC-320 forwards notification.created from the account topic', async () => {
    const events: [string, unknown][] = [];
    const sub = await subscribeLive({
      url: 'https://project.supabase.example',
      apikey: 'k',
      topic: 'notifications:a1',
      token: async () => 't',
      onEvent: (event, payload) => events.push([event, payload]),
      onStatus: () => undefined,
    });
    expect(state.topic).toBe('notifications:a1');
    state.handlers.get('notification.created')!({ payload: { notificationId: 'n1', type: 'reminder' } });
    expect(events).toEqual([['notification.created', { notificationId: 'n1', type: 'reminder' }]]);
    await sub.close();
  });

  it('reports failure when no token can be had (polling continues)', async () => {
    const statuses: string[] = [];
    const sub = await subscribeLive({
      url: 'https://project.supabase.example',
      apikey: 'k',
      topic: 'thread:t2',
      token: async () => {
        throw new Error('SERVICE_UNAVAILABLE');
      },
      onEvent: () => undefined,
      onStatus: (status) => statuses.push(status),
    });
    expect(statuses).toEqual(['connecting', 'failed']);
    await sub.close();
  });
});
