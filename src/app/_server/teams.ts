import { teamsActivitySchema, teamsChannelUpdate } from '@/channels/teams/activity';
import { allowedServiceUrl } from '@/channels/teams/connector';
import { teamsPackage } from '@/channels/teams/package';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/rate-limit';
import { readTextCapped } from '@/lib/request';

import { container } from './container';

const MAX_BYTES = 256 * 1024;

/**
 * API-269 (ADR-050, SEC-105): size, signature, claims and the address for answers are checked before anything of the message
 * is used or stored. A message the app does not read is acknowledged and ignored.
 */
export async function receiveTeamsActivity(request: Request): Promise<void> {
  const c = container();
  if (!c.teamsVerifier) throw new AppError('NOT_FOUND');
  const body = await readTextCapped(request, MAX_BYTES);
  const caller = await c.teamsVerifier.verify(request.headers.get('authorization'));
  if (!caller.ok) throw new AppError(caller.retry ? 'SERVICE_UNAVAILABLE' : 'WEBHOOK_SIGNATURE_INVALID');
  await enforceRateLimit(c.globalDb, 'webhook:teams', RATE_LIMITS.teamsWebhook, c.clock);
  let json: unknown = null;
  try {
    json = body === null ? null : JSON.parse(body);
  } catch {
    // ignored below
  }
  const activity = teamsActivitySchema.safeParse(json);
  if (!activity.success) return logger.warn({ event: 'teams.update_ignored' });
  // The signed address must be the one in the message: our key would go there.
  if (activity.data.serviceUrl !== caller.serviceUrl || !allowedServiceUrl(caller.serviceUrl))
    throw new AppError('WEBHOOK_SIGNATURE_INVALID');
  const update = teamsChannelUpdate(activity.data, c.hashSalt);
  if (update) await c.teams.receive(update);
}

/** API-270: the app package, while customers can link Teams. */
export async function currentTeamsPackage(): Promise<Uint8Array<ArrayBuffer>> {
  const { env, teams } = container();
  if (!env.TEAMS_APP_ID || !env.NEXT_PUBLIC_APP_URL || !(await teams.available()))
    throw new AppError('SERVICE_UNAVAILABLE', { detail: 'This channel is not set up.' });
  return teamsPackage(env.TEAMS_APP_ID, env.NEXT_PUBLIC_APP_URL);
}
