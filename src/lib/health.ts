import { z } from 'zod';

import { AppError } from './errors';
import type { Clock } from './time/clock';

/** Response body of API-001 GET /health (openapi.yaml `Health`). Returns no data beyond status. */
export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  db: z.literal('ok'),
  time: z.iso.datetime(),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

/** A trivial database round trip. Resolves when the database answered. */
export type DatabasePing = () => Promise<void>;

export const DEFAULT_DB_TIMEOUT_MS = 3000;

/** Runs `ping` with a timeout; any failure or timeout means the database is unavailable. */
export async function checkDatabase(ping: DatabasePing, timeoutMs = DEFAULT_DB_TIMEOUT_MS): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), timeoutMs);
  });
  try {
    return await Promise.race([ping().then(() => true as const), timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export interface HealthDeps {
  ping: DatabasePing;
  clock: Clock;
  timeoutMs?: number;
}

/**
 * API-001: touches the database with a trivial query (which also keeps the free Supabase project active,
 * ADR-013). Throws SERVICE_UNAVAILABLE (503) when the database does not answer.
 */
export async function getHealth(deps: HealthDeps): Promise<HealthResponse> {
  const up = await checkDatabase(deps.ping, deps.timeoutMs);
  if (!up) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Database unavailable or paused.' });
  return { status: 'ok', db: 'ok', time: deps.clock.now().toISOString() };
}
