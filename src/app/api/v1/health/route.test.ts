import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '@/lib/errors';
import type * as RateLimit from '@/lib/rate-limit';

const sqlMock = vi.fn();
const limitMock = vi.fn();
vi.mock('@/lib/db/client', () => ({
  getSql: () => sqlMock,
  getDb: () => ({}),
  pingDatabase: async () => {
    await sqlMock();
  },
}));
// CR-020 C1: the limiter runs on the login-level connection.
vi.mock('@/lib/db/global', () => ({ getGlobalDb: () => ({}) }));
vi.mock('@/lib/rate-limit', async (original) => ({
  ...(await original<typeof RateLimit>()),
  enforceRateLimit: (...args: unknown[]) => limitMock(...args),
}));

const { GET } = await import('./route');

describe('GET /api/v1/health (API-001)', () => {
  afterEach(() => {
    sqlMock.mockReset();
    limitMock.mockReset();
  });

  it('US-031 answers 200 with the Health body when the database responds', async () => {
    sqlMock.mockResolvedValue([{ '?column?': 1 }]);
    limitMock.mockResolvedValue(undefined);
    const res = await GET(new Request('https://app.test/api/v1/health'), {});
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ status: 'ok', db: 'ok' });
    expect(Number.isNaN(Date.parse(String(body.time)))).toBe(false);
    expect(String(limitMock.mock.calls[0]?.[1])).toMatch(/^ip:[0-9a-f]{64}:health$/);
  });

  it('US-031 answers 503 problem+json when the database is unavailable (limiter failure is not masked)', async () => {
    sqlMock.mockRejectedValue(new Error('ECONNREFUSED'));
    limitMock.mockRejectedValue(new Error('ECONNREFUSED'));
    const res = await GET(
      new Request('https://app.test/api/v1/health', { headers: { 'accept-language': 'ar' } }),
      {},
    );
    expect(res.status).toBe(503);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
    expect(JSON.stringify(body)).not.toContain('ECONNREFUSED');
  });

  it('TD-001 answers 429 after 60 requests per minute from one IP', async () => {
    limitMock.mockRejectedValue(new AppError('RATE_LIMITED', { retryAfterSeconds: 5 }));
    const res = await GET(new Request('https://app.test/api/v1/health'), {});
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('5');
    expect(sqlMock).not.toHaveBeenCalled();
  });
});
