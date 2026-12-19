import { saltedHash } from '@/lib/crypto/hash';
import { pingDatabase } from '@/lib/db/client';
import { getGlobalDb } from '@/lib/db/global';
import { serverEnv } from '@/lib/env';
import { isAppError } from '@/lib/errors';
import { getHealth } from '@/lib/health';
import { jsonResponse, withApi } from '@/lib/http';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { clientIp } from '@/lib/request';
import { systemClock } from '@/lib/time/clock';

// API-001 (US-031, FR-031): liveness + database check for the uptime monitor. Public, returns no data.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export const GET = withApi('GET /api/v1/health', async (request) => {
  // 60/min per IP (TD-001). The limiter itself needs the database: if that fails, the health check
  // below reports 503, so only a real RATE_LIMITED is surfaced here.
  try {
    const salt = serverEnv().IP_HASH_SALT ?? 'msq-local-development-salt';
    await enforceRateLimit(
      getGlobalDb(),
      `ip:${saltedHash(salt, 'ip', clientIp(request))}:health`,
      RATE_LIMITS.health,
      systemClock,
    );
  } catch (error) {
    if (isAppError(error) && error.code === 'RATE_LIMITED') throw error;
  }
  const body = await getHealth({
    ping: pingDatabase,
    clock: systemClock,
  });
  return jsonResponse(body);
});
