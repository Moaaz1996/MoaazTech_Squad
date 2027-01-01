import type { Db, SystemDb } from '@/lib/db/types';
import { logger } from '@/lib/logger';
import { STORAGE_PREFIX, type ObjectStore } from '@/lib/storage/object-store';
import type { Clock } from '@/lib/time/clock';

import * as repo from './repo';

/** RULE-072: security activity log entries are kept 365 days. */
export const ACTIVITY_LOG_DAYS = 365;
const DAY_MS = 86_400_000;

export interface RetentionStep {
  name: string;
  run(accountId: string): Promise<unknown>;
  /** CR-020 C2b: once per account (in the owner's run); the other steps clean what each member can see. */
  accountWide?: boolean;
}

export interface RetentionDeps {
  db: Db;
  /**
   * C1 (ADR-022 §1): queue rows, sessions, sign-in state and caches are platform housekeeping, a named system step
   * (`msq_system`), handed in by the container; the account steps run on the tenant connection.
   */
  system: SystemDb;
  clock: Clock;
  store: ObjectStore | null;
  /** Steps owned by other modules (chat retention, Trash, proposals, notifications), in order. */
  nightlySteps: RetentionStep[];
  hourlySteps: RetentionStep[];
  /** CR-037 (RULE-179): after the deletions of the night. */
  checkStorage: (accountId: string) => Promise<unknown>;
}

/**
 * Nightly and hourly retention jobs (DEV-39, TD-026; data-model.md §5). Each step runs on its own: a failing
 * step is logged and the others still run; the job is retried when any step failed. Deleting history never
 * deletes what it was about (RULE-072). CR-020 C2b: every active member of an organization has an own run, because the
 * private conversations, tasks, notes and alerts of one member are invisible to every other one, the owner included.
 */
export class RetentionService {
  constructor(private readonly deps: RetentionDeps) {}

  async nightly(accountId: string): Promise<{ failed: string[] }> {
    const steps: RetentionStep[] = [
      ...this.deps.nightlySteps,
      { name: 'activity_log', run: (a) => this.purgeActivityLog(a), accountWide: true },
      { name: 'meeting_audio', run: (a) => this.purgeMeetingAudio(a) },
      { name: 'storage_notice', run: (a) => this.deps.checkStorage(a), accountWide: true }, // RULE-179
      { name: 'housekeeping', run: (a) => this.housekeeping(a), accountWide: true },
    ];
    return this.runSteps(accountId, steps);
  }

  hourly(accountId: string): Promise<{ failed: string[] }> {
    return this.runSteps(accountId, this.deps.hourlySteps);
  }

  private async runSteps(accountId: string, steps: RetentionStep[]): Promise<{ failed: string[] }> {
    const failed: string[] = [];
    const ownersRun = (await repo.currentRole(this.deps.db)) === 'owner';
    for (const step of steps) {
      if (step.accountWide && !ownersRun) continue;
      try {
        await step.run(accountId);
      } catch (error) {
        failed.push(step.name);
        logger.error({ event: 'retention.step_failed', step: step.name, errorType: (error as Error).name });
      }
    }
    return { failed };
  }

  /** TC-188: 364-day entries stay, 365-day entries go. */
  purgeActivityLog(accountId: string): Promise<number> {
    const before = new Date(this.deps.clock.now().getTime() - ACTIVITY_LOG_DAYS * DAY_MS);
    return repo.purgeActivityLog(this.deps.db, accountId, before);
  }

  /** RULE-036: audio objects are deleted 30 days after transcription unless the owner keeps them. */
  async purgeMeetingAudio(accountId: string): Promise<number> {
    const { db, clock, store } = this.deps;
    if (!store) return 0;
    const due = await repo.dueMeetingAudio(db, accountId, clock.now());
    // DEF-059: the folder first, also with a part that was uploaded but never reported to us; after an error the meeting is still due.
    for (const id of new Set(due.map((chunk) => chunk.meeting_id)))
      for (const key of await store.list(`${STORAGE_PREFIX.meetingAudio}${accountId}/${id}/`))
        await store.delete(key);
    for (const chunk of due) {
      if (chunk.video_key) await store.delete(chunk.video_key); // RULE-176: the video goes with the sound
      await store.delete(chunk.storage_key);
      await repo.clearChunkAudio(db, accountId, chunk.id);
    }
    return due.length;
  }

  async housekeeping(accountId: string): Promise<void> {
    const now = this.deps.clock.now();
    await repo.housekeepAccount(this.deps.system, accountId, now);
    await repo.housekeepGlobal(this.deps.system, now);
  }
}
