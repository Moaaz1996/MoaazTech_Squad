import type { Db } from '@/lib/db/types';

import type { Learned, MemoryKind } from './learn';

/** SQL of `public.agent_memory`. The row rules allow only the rows of the person of the request (SEC-098). */
export interface MemoryRow {
  id: string;
  agent_id: string;
  kind: MemoryKind;
  content: string;
  edited: boolean;
  seen_at: Date;
}

const MINE = `account_id = $1 and owner_user_id = (select app.current_user_id())`;

export async function isOn(db: Db, accountId: string): Promise<boolean> {
  const [row] = await db.query<{ on: boolean }>(
    `select m.agent_memory as on from public.membership m
     where m.account_id = $1 and m.user_id = (select app.current_user_id()) and m.state = 'active'`,
    [accountId],
  );
  return row?.on ?? false;
}

export async function setOn(db: Db, on: boolean): Promise<void> {
  await db.query(`select app.set_agent_memory($1)`, [on]);
}

/** Agents with entries, also those that this person may not use now (EC-336). */
export async function list(
  db: Db,
  accountId: string,
): Promise<(MemoryRow & { name_en: string; name_ar: string })[]> {
  return db.query(
    `select x.id, x.agent_id, x.kind, x.content, x.edited, x.seen_at, g.name_en, g.name_ar
     from public.agent_memory x join public.agent g on g.id = x.agent_id and g.account_id = x.account_id
     where x.account_id = $1 and x.owner_user_id = (select app.current_user_id())
     order by g.name_en, x.agent_id, x.seen_at desc, x.id`,
    [accountId],
  );
}

/** The newest preferences, then the facts that match the question, best first (RULE-165). */
export async function matching(
  db: Db,
  accountId: string,
  agentId: string,
  query: string | null,
  limits: { preferences: number; facts: number },
): Promise<MemoryRow[]> {
  return db.query<MemoryRow>(
    `(select id, agent_id, kind, content, edited, seen_at from public.agent_memory
      where ${MINE} and agent_id = $2 and kind = 'preference' order by seen_at desc, id limit $4)
     union all
     (select x.id, x.agent_id, x.kind, x.content, x.edited, x.seen_at
      from public.agent_memory x,
           (select to_tsquery('simple', $3) || to_tsquery('english', $3) || to_tsquery('arabic', $3) as tsq) q
      where x.account_id = $1 and x.owner_user_id = (select app.current_user_id()) and x.agent_id = $2
        and x.kind = 'fact' and $3::text is not null and x.tsv @@ q.tsq
      order by ts_rank_cd(x.tsv, q.tsq) desc, x.seen_at desc, x.id limit $5)`,
    [accountId, agentId, query, limits.preferences, limits.facts],
  );
}

/** EC-333: the same entry again only gets the new date. */
export async function keep(
  db: Db,
  args: {
    accountId: string;
    agentId: string;
    messageId: string;
    entry: Learned;
    hash: string;
    now: Date;
  },
): Promise<void> {
  await db.query(
    `insert into public.agent_memory (account_id, agent_id, kind, content, content_hash, source_message_id, seen_at, created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $7)
     on conflict on constraint agent_memory_once_uk do update set seen_at = greatest(agent_memory.seen_at, excluded.seen_at)`,
    [args.accountId, args.agentId, args.entry.kind, args.entry.content, args.hash, args.messageId, args.now],
  );
}

/** RULE-165 (5): the oldest entries make place, never one that the person changed. */
export async function trim(db: Db, accountId: string, agentId: string, max: number): Promise<void> {
  await db.query(
    `delete from public.agent_memory where ${MINE} and id in (
       select x.id from public.agent_memory x
       where x.account_id = $1 and x.owner_user_id = (select app.current_user_id()) and x.agent_id = $2 and not x.edited
       order by x.seen_at, x.id
       limit greatest(0, (select count(*) from public.agent_memory y
                          where y.account_id = $1 and y.owner_user_id = (select app.current_user_id())
                            and y.agent_id = $2) - $3::int))`,
    [accountId, agentId, max],
  );
}

export async function find(db: Db, accountId: string, id: string): Promise<MemoryRow | undefined> {
  const [row] = await db.query<MemoryRow>(
    `select id, agent_id, kind, content, edited, seen_at from public.agent_memory where ${MINE} and id = $2`,
    [accountId, id],
  );
  return row;
}

/** False: another entry of this agent already says it. */
export async function change(
  db: Db,
  accountId: string,
  id: string,
  content: string,
  hash: string,
  now: Date,
): Promise<boolean> {
  const rows = await db.query(
    `update public.agent_memory x set content = $3, content_hash = $4, edited = true, seen_at = $5
     where x.account_id = $1 and x.owner_user_id = (select app.current_user_id()) and x.id = $2
       and not exists (select 1 from public.agent_memory y
                       where y.account_id = $1 and y.owner_user_id = x.owner_user_id and y.agent_id = x.agent_id
                         and y.content_hash = $4 and y.id <> x.id)
     returning x.id`,
    [accountId, id, content, hash, now],
  );
  return rows.length > 0;
}

export async function remove(db: Db, accountId: string, id: string): Promise<boolean> {
  return (
    (
      await db.query(`delete from public.agent_memory where ${MINE} and id = $2 returning id`, [
        accountId,
        id,
      ])
    ).length > 0
  );
}

export async function removeAll(db: Db, accountId: string, agentId: string): Promise<void> {
  await db.query(`delete from public.agent_memory where ${MINE} and agent_id = $2`, [accountId, agentId]);
}
