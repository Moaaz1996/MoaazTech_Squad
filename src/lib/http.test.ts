import { Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { AppError } from './errors';
import { jsonResponse, withApi } from './http';
import { createLogger } from './logger';

function capturingLogger() {
  const lines: Record<string, unknown>[] = [];
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = 'info';
  const logger = createLogger(
    new Writable({
      write(chunk: Buffer, _e, cb) {
        lines.push(JSON.parse(chunk.toString()) as Record<string, unknown>);
        cb();
      },
    }),
  );
  process.env.LOG_LEVEL = previous;
  return { lines, logger };
}

const options = (logger: ReturnType<typeof createLogger>) => ({
  logger,
  newRequestId: () => 'req-123',
  monotonicNow: (() => {
    let t = 0;
    return () => (t += 5);
  })(),
});

describe('jsonResponse', () => {
  it('sends JSON that is never cached', async () => {
    const res = jsonResponse({ ok: true }, { status: 201, headers: { 'X-A': 'b' } });
    expect(res.status).toBe(201);
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('x-a')).toBe('b');
    expect(await res.json()).toEqual({ ok: true });
  });
});

describe('withApi', () => {
  it('passes request id and negotiated locale to the handler and logs one content-free line', async () => {
    const { lines, logger } = capturingLogger();
    const handler = withApi(
      'GET /api/v1/x',
      async (_req, ctx) => jsonResponse({ requestId: ctx.requestId, locale: ctx.locale }),
      options(logger),
    );
    const res = await handler(
      new Request('https://a.test/api/v1/x', { headers: { 'accept-language': 'ar' } }),
      {},
    );
    expect(await res.json()).toEqual({ requestId: 'req-123', locale: 'ar' });
    expect(res.headers.get('x-request-id')).toBe('req-123');
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      event: 'http.request',
      route: 'GET /api/v1/x',
      status: 200,
      durationMs: 5,
    });
  });

  it('maps an AppError to problem+json in the request language', async () => {
    const { lines, logger } = capturingLogger();
    const handler = withApi(
      'POST /api/v1/x',
      async () => {
        throw new AppError('MESSAGE_TOO_LONG');
      },
      options(logger),
    );
    const res = await handler(
      new Request('https://a.test/api/v1/x', { headers: { 'accept-language': 'en' } }),
      {},
    );
    expect(res.status).toBe(422);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    expect(res.headers.get('x-request-id')).toBe('req-123');
    expect(await res.json()).toMatchObject({
      code: 'MESSAGE_TOO_LONG',
      rule: 'RULE-009',
      requestId: 'req-123',
    });
    expect(lines.map((l) => l.event)).toEqual(['http.request']);
    expect(lines[0]).toMatchObject({ status: 422, code: 'MESSAGE_TOO_LONG' });
  });

  it('turns unexpected errors into INTERNAL_ERROR and logs only the error type', async () => {
    const { lines, logger } = capturingLogger();
    const handler = withApi(
      'GET /api/v1/boom',
      async () => {
        throw new TypeError('owner@example.test leaked in message');
      },
      options(logger),
    );
    const res = await handler(new Request('https://a.test/api/v1/boom'), {});
    expect(res.status).toBe(500);
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(body)).not.toContain('owner@example.test');
    expect(lines[0]).toMatchObject({ event: 'http.error', code: 'INTERNAL_ERROR', errorType: 'TypeError' });
    expect(JSON.stringify(lines)).not.toContain('owner@example.test');
  });

  it('logs non-Error throwables by type', async () => {
    const { lines, logger } = capturingLogger();
    const handler = withApi(
      'GET /api/v1/str',
      async () => {
        throw 'plain string' as unknown as Error;
      },
      options(logger),
    );
    const res = await handler(new Request('https://a.test/api/v1/str'), {});
    expect(res.status).toBe(500);
    expect(lines[0]).toMatchObject({ errorType: 'string' });
  });

  it('works with default options', async () => {
    const handler = withApi('GET /api/v1/default', async () => jsonResponse({}));
    const res = await handler(new Request('https://a.test/api/v1/default'), {});
    expect(res.headers.get('x-request-id')).toMatch(/^[0-9a-f-]{36}$/);
  });
});
