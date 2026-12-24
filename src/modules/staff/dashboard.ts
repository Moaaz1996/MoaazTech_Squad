import { sha256Hex } from '@/lib/crypto/hash';
import type { StaffDb } from '@/lib/db/types';
import { databaseRefusal } from '@/lib/errors';
import { logger } from '@/lib/logger';
import type { Clock } from '@/lib/time/clock';
import { isValidTimeZone } from '@/lib/time/zones';
import { BUILTIN_AGENTS } from '@/modules/agents';

import * as repo from './repo';

/** RULE-141 (P): the numbers are at most one minute old. */
export const DASHBOARD_MAX_AGE_MS = 60_000;
const TOP_AGENTS = 5;

export interface PlatformDashboard {
  generatedAt: string;
  timeZone: string;
  /** A group is missing without its permission (EC-264) and null when it cannot be read now (EC-265). */
  accounts?: {
    users: number;
    newUsersToday: number;
    activePersonal: number;
    activeTeams: number;
    runningTrials: number;
    trialsEndingSoon: number;
    newUsersByDay: { day: string; count: number }[];
  } | null;
  answers?: {
    today: number;
    last30Days: number;
    topAgents: { catalogueAgentId: string; nameEn: string; nameAr: string; count: number }[];
    otherAgents: number;
  } | null;
  failures?: { failedAnswers24h: number } | null;
  attention: { kind: AttentionKind; count: number }[] | null;
}
export type AttentionKind =
  'accounts_waiting' | 'trials_ending' | 'platform_ai_not_working' | 'no_default_trial_plan';

/** What the staff member may see; the database checks it again for each group. */
export interface DashboardAccess {
  accounts: boolean;
  answers: boolean;
  failures: boolean;
  /** The platform owner, or somebody who may change the state of accounts: they get other entries. */
  attention: 'owner' | 'state' | 'view' | null;
}

/** A fixed id for a built-in agent; the catalogue takes it over (ADR-029), so links and lists stay the same. */
export function catalogueAgentId(slug: string): string {
  const h = sha256Hex(`catalogue-agent:${slug}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-8${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

function answersOf(row: repo.AnswerTotals): NonNullable<PlatformDashboard['answers']> {
  // Names from our own list: a customer may have renamed the agent in the account (RULE-116).
  const named = row.agents.flatMap(({ slug, count }) => {
    const agent = BUILTIN_AGENTS.find((a) => a.slug === slug);
    return agent
      ? [{ catalogueAgentId: catalogueAgentId(slug), nameEn: agent.nameEn, nameAr: agent.nameAr, count }]
      : [];
  });
  const topAgents = named.slice(0, TOP_AGENTS);
  return {
    today: row.today,
    last30Days: row.last30Days,
    topAgents,
    otherAgents: row.last30Days - topAgents.reduce((sum, a) => sum + a.count, 0),
  };
}

function attentionOf(row: repo.AttentionTotals): NonNullable<PlatformDashboard['attention']> {
  const all: { kind: AttentionKind; count: number }[] = [
    { kind: 'accounts_waiting', count: row.accountsWaiting },
    { kind: 'platform_ai_not_working', count: row.platformAiNotWorking },
    { kind: 'no_default_trial_plan', count: row.noDefaultTrialPlan },
    { kind: 'trials_ending', count: row.trialsEnding },
  ];
  return all.filter((entry) => entry.count > 0);
}

/**
 * CR-022 (US-138, FR-155, RULE-141; ADR-043 §2): the totals of the whole platform. Every group is read on its own, so one
 * that fails or takes too long is null and the others appear. Kept for a minute per permission set and time zone.
 */
export class DashboardTotals {
  private readonly kept = new Map<string, { until: number; value: Promise<PlatformDashboard> }>();

  constructor(private readonly deps: { db: () => StaffDb; clock: Clock }) {}

  read(staffId: string, access: DashboardAccess, timeZone: string | undefined): Promise<PlatformDashboard> {
    const zone = timeZone && isValidTimeZone(timeZone) ? timeZone : 'UTC';
    const now = this.deps.clock.now().getTime();
    for (const [key, entry] of this.kept) if (entry.until <= now) this.kept.delete(key);
    const key = JSON.stringify([access.accounts, access.answers, access.failures, access.attention, zone]);
    const kept = this.kept.get(key);
    if (kept) return kept.value;
    const value = this.load(staffId, access, zone);
    this.kept.set(key, { until: now + DASHBOARD_MAX_AGE_MS, value });
    value.catch(() => this.kept.delete(key));
    return value;
  }

  private async load(staffId: string, access: DashboardAccess, zone: string): Promise<PlatformDashboard> {
    const db = this.deps.db();
    let timeZone = zone;
    const group = async <G extends repo.TotalsGroup>(
      name: G,
      allowed: boolean,
    ): Promise<repo.Totals[G] | null | undefined> => {
      if (!allowed) return undefined;
      try {
        const totals = await repo.platformTotals(db, staffId, name, zone);
        timeZone = totals.timeZone;
        return totals;
      } catch (error) {
        if (databaseRefusal(error)) throw error; // the permission was taken away meanwhile
        logger.error({
          event: 'staff.dashboard_group_failed',
          group: name,
          errorType: (error as Error).name,
        });
        return null;
      }
    };
    const [accounts, answers, failures, attention] = await Promise.all([
      group('accounts', access.accounts),
      group('answers', access.answers),
      group('failures', access.failures),
      group('attention', access.attention !== null),
    ]);
    const {
      users,
      newUsersToday,
      activePersonal,
      activeTeams,
      runningTrials,
      trialsEndingSoon,
      newUsersByDay,
    } = accounts ?? ({} as repo.AccountTotals);
    return {
      generatedAt: this.deps.clock.now().toISOString(),
      timeZone,
      ...(accounts === undefined
        ? {}
        : {
            accounts: accounts && {
              users,
              newUsersToday,
              activePersonal,
              activeTeams,
              runningTrials,
              trialsEndingSoon,
              newUsersByDay,
            },
          }),
      ...(answers === undefined ? {} : { answers: answers && answersOf(answers) }),
      ...(failures === undefined
        ? {}
        : { failures: failures && { failedAnswers24h: failures.failedAnswers24h } }),
      attention: attention === undefined ? [] : attention && attentionOf(attention),
    };
  }
}
