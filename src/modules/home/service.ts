import { toNumber, type Db } from '@/lib/db/types';
import type { Clock } from '@/lib/time/clock';
import { addLocalDays, isoDate, localParts, zonedToUtc } from '@/lib/time/local';

/** RULE-185: today and the 6 days before, and the 7 days before that. */
export interface WeekNumber {
  now: number;
  before: number;
}

export interface HomeNumbers {
  week: Record<'conversations' | 'answers' | 'tasks' | 'meetings', WeekNumber>;
  /** Answers of agents on each of the last 14 days, oldest first. */
  days: { date: string; answers: number }[];
  /** The agents with the most answers in the last 30 days, at most 5. */
  agents: { agentId: string; answers: number }[];
}

export interface HomeWaiting {
  lateTasks: number;
  suggestions: number;
  /** Minutes that were finished in the last 7 days, newest first, at most 3. */
  minutes: { meetingId: string; title: string }[];
}

const CHART_DAYS = 14;
const AGENT_DAYS = 30;

/**
 * The numbers on Home (CR-042, US-181, FR-202, RULE-185): counted from the person's own rows, by the days of the person's time
 * zone. Row rules keep a colleague's rows out; no content is read and no AI is asked.
 */
export class HomeService {
  constructor(private readonly deps: { db: Db; clock: Clock }) {}

  async numbers(accountId: string, zone: string): Promise<HomeNumbers> {
    const { db, clock } = this.deps;
    const today = localParts(clock.now(), zone);
    const dayStart = (daysAgo: number) =>
      zonedToUtc({ ...addLocalDays(today, -daysAgo), hour: 0, minute: 0 }, zone);
    const [answers, week] = await Promise.all([
      db.query<{ day: string; agent_id: string | null; n: unknown }>(
        `select to_char(created_at at time zone $3, 'YYYY-MM-DD') as day, agent_id, count(*) as n from public.message
         where account_id = $1 and author_type = 'agent' and status = 'complete' and created_at >= $2
         group by 1, 2`,
        [accountId, dayStart(AGENT_DAYS - 1), zone],
      ),
      db.query<{ kind: 'conversations' | 'tasks' | 'meetings'; now: unknown; before: unknown }>(
        `select 'conversations' as kind, count(distinct thread_id) filter (where created_at >= $3) as now,
                count(distinct thread_id) filter (where created_at < $3) as before
           from public.message where account_id = $1 and author_type = 'owner' and created_at >= $2
         union all
         -- A task has no time of its own for "done" yet (DEV-281): its last change stands for it.
         select 'tasks', count(*) filter (where updated_at >= $3), count(*) filter (where updated_at < $3)
           from public.task where account_id = $1 and status = 'done' and trashed_at is null and updated_at >= $2
         union all
         select 'meetings', count(*) filter (where created_at >= $3), count(*) filter (where created_at < $3)
           from public.meeting where account_id = $1 and trashed_at is null and created_at >= $2`,
        [accountId, dayStart(13), dayStart(6)],
      ),
    ]);
    const perDay = new Map<string, number>();
    const perAgent = new Map<string, number>();
    for (const row of answers) {
      const n = toNumber(row.n);
      perDay.set(row.day, (perDay.get(row.day) ?? 0) + n);
      if (row.agent_id) perAgent.set(row.agent_id, (perAgent.get(row.agent_id) ?? 0) + n);
    }
    const days = Array.from({ length: CHART_DAYS }, (_, i) => {
      const date = isoDate(addLocalDays(today, i - CHART_DAYS + 1));
      return { date, answers: perDay.get(date) ?? 0 };
    });
    const sum = (list: typeof days) => list.reduce((total, d) => total + d.answers, 0);
    const of = (kind: 'conversations' | 'tasks' | 'meetings'): WeekNumber => {
      const row = week.find((w) => w.kind === kind);
      return { now: toNumber(row?.now ?? 0), before: toNumber(row?.before ?? 0) };
    };
    return {
      week: {
        conversations: of('conversations'),
        answers: { now: sum(days.slice(7)), before: sum(days.slice(0, 7)) },
        tasks: of('tasks'),
        meetings: of('meetings'),
      },
      days,
      agents: [...perAgent]
        .map(([agentId, n]) => ({ agentId, answers: n }))
        .sort((a, b) => b.answers - a.answers || a.agentId.localeCompare(b.agentId))
        .slice(0, 5),
    };
  }

  async waiting(accountId: string): Promise<HomeWaiting> {
    const { db, clock } = this.deps;
    const now = clock.now();
    const [counts, minutes] = await Promise.all([
      db.query<{ late: unknown; suggestions: unknown }>(
        `select (select count(*) from public.task
                 where account_id = $1 and status <> 'done' and trashed_at is null and due_at < $2) as late,
                (select count(*) from public.proposal
                 where account_id = $1 and status = 'pending' and expires_at > $2) as suggestions`,
        [accountId, now],
      ),
      db.query<{ id: string; title: string | null }>(
        `select m.id, m.title from public.mom o join public.meeting m on m.id = o.meeting_id and m.account_id = o.account_id
         where o.account_id = $1 and m.trashed_at is null and m.status = 'ready' and o.created_at > $2
         order by o.created_at desc, m.id limit 3`,
        [accountId, new Date(now.getTime() - 7 * 86_400_000)],
      ),
    ]);
    return {
      lateTasks: toNumber(counts[0]?.late ?? 0),
      suggestions: toNumber(counts[0]?.suggestions ?? 0),
      minutes: minutes.map((m) => ({ meetingId: m.id, title: m.title ?? '' })),
    };
  }
}
