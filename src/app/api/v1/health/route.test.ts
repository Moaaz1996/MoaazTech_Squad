import { afterEach, describe, expect, it, vi } from 'vitest';

const sqlMock = vi.fn();
vi.mock('@/lib/db/client', () => ({ getSql: () => sqlMock }));

const { GET } = await import('./route');

describe('GET /api/v1/health (API-001)', () => {
  afterEach(() => sqlMock.mockReset());

  it('US-031 answers 200 with the Health body when the database responds', async () => {
    sqlMock.mockResolvedValue([{ '?column?': 1 }]);
    const res = await GET(new Request('https://app.test/api/v1/health'), {});
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = (await res.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ status: 'ok', db: 'ok' });
    expect(Number.isNaN(Date.parse(String(body.time)))).toBe(false);
    expect(sqlMock).toHaveBeenCalledTimes(1);
  });

  it('US-031 answers 503 problem+json when the database is unavailable', async () => {
    sqlMock.mockRejectedValue(new Error('ECONNREFUSED'));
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
});
