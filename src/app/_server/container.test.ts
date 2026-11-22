import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetServerEnvCache } from '@/lib/env';

describe('composition root', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    resetServerEnvCache();
    vi.resetModules();
  });

  it('refuses to start without the server secrets (SERVICE_UNAVAILABLE, no details leaked)', async () => {
    vi.stubEnv('APP_KEK', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    const { container, setContainerForTests } = await import('./container');
    setContainerForTests(undefined);
    expect(() => container()).toThrowError(expect.objectContaining({ code: 'SERVICE_UNAVAILABLE' }));
  });

  it('builds the services from the environment once and reuses them', async () => {
    vi.stubEnv('APP_KEK', Buffer.alloc(32, 3).toString('base64'));
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://proj.supabase.test');
    vi.stubEnv('SUPABASE_SECRET_KEY', 'test-only');
    vi.stubEnv('DATABASE_URL', 'postgresql://u:p@127.0.0.1:1/db');
    const { container } = await import('./container');
    const first = container();
    expect(container()).toBe(first);
    expect(first.notices.currentNoticeVersion).toBe(1);
  });
});
