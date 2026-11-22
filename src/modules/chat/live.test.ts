import { describe, expect, it } from 'vitest';

import { noopPublisher, SupabaseBroadcastPublisher } from './live';

describe('Realtime Broadcast publisher (ADR-017)', () => {
  it('US-013 posts each event to the private thread topic with the server key', async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const publisher = new SupabaseBroadcastPublisher({
      url: 'https://proj.supabase.test/',
      secretKey: 'test-only',
      fetch: (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(null, { status: 202 });
      }) as unknown as typeof fetch,
    });
    await publisher.publish('t1', 'message.delta', { messageId: 'm', text: 'Hi' });
    expect(calls[0]!.url).toBe(
      'https://proj.supabase.test/realtime/v1/api/broadcast/thread%3At1/events/message.delta?private=true',
    );
    expect(calls[0]!.init.method).toBe('POST');
    expect(new Headers(calls[0]!.init.headers).get('apikey')).toBe('test-only');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ messageId: 'm', text: 'Hi' });
  });

  it('never fails a reply: errors and refusals are swallowed', async () => {
    const failing = new SupabaseBroadcastPublisher({
      url: 'https://x.test',
      secretKey: 'k',
      fetch: (async () => {
        throw new TypeError('fetch failed');
      }) as unknown as typeof fetch,
    });
    await expect(failing.publish('t', 'turn.status', {})).resolves.toBeUndefined();
    const refused = new SupabaseBroadcastPublisher({
      url: 'https://x.test',
      secretKey: 'k',
      fetch: (async () => new Response(null, { status: 403 })) as unknown as typeof fetch,
    });
    await expect(refused.publish('t', 'turn.status', {})).resolves.toBeUndefined();
    await expect(noopPublisher.publish('t', 'turn.status', {})).resolves.toBeUndefined();
  });
});
