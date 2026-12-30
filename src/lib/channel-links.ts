import type { Db } from './db/types';

/** The messaging channels that need a link before anything can be sent there (RULE-038, RULE-042, RULE-173). */
export const LINKED_CHANNELS = ['telegram', 'teams'] as const;
export type LinkedChannel = (typeof LINKED_CHANNELS)[number];

/** The channels the person linked in this account; Teams counts only while the platform owner has it open. */
export async function linkedChannels(db: Db, accountId: string): Promise<Set<LinkedChannel>> {
  const rows = await db.query<{ channel: LinkedChannel }>(
    `select distinct channel from public.channel_link
     where account_id = $1 and status = 'active' and (channel <> 'teams' or app.teams_channel_open())`,
    [accountId],
  );
  return new Set(rows.map((r) => r.channel));
}

/** Whether all of the chosen channels can be used: in-app and e-mail always, the others once they are linked. */
export async function canUseChannels(db: Db, accountId: string, chosen: Iterable<string>): Promise<boolean> {
  const needed = LINKED_CHANNELS.filter((c) => new Set(chosen).has(c));
  if (needed.length === 0) return true;
  const linked = await linkedChannels(db, accountId);
  return needed.every((c) => linked.has(c));
}
