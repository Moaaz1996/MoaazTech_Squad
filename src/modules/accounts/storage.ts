import { toNumber, type Db } from '@/lib/db/types';
import { logger } from '@/lib/logger';

import * as repo from './repo';

/** How much of the storage of the plan is used; `limitBytes` null: the place has no storage limit. */
export interface StorageUse {
  usedBytes: number;
  limitBytes: number | null;
}

/** CR-037 (RULE-176, RULE-179): the storage of the open account, and its notices at 80 % and when it is full. */
export class StorageService {
  constructor(
    private readonly deps: {
      db: Db;
      /** One notice to one person of the account, in the app and by the channels they chose for alerts. */
      tell: (accountId: string, userId: string, level: 80 | 100, use: StorageUse) => Promise<unknown>;
    },
  ) {}

  async use(): Promise<StorageUse> {
    const [limits, usage] = await Promise.all([
      repo.currentEntitlements(this.deps.db),
      repo.currentUsage(this.deps.db),
    ]);
    const limit = toNumber(limits?.storage_quota_bytes ?? 0);
    return { usedBytes: toNumber(usage?.storage_bytes ?? 0), limitBytes: limit > 0 ? limit : null };
  }

  /** After each stored file and every night. Never fails the work that called it. */
  async check(accountId: string): Promise<void> {
    try {
      const people = await repo.noteStorageUse(this.deps.db);
      if (people.length === 0) return;
      const use = await this.use();
      for (const { level, user_id: userId } of people) await this.deps.tell(accountId, userId, level, use);
    } catch (error) {
      logger.error({ event: 'accounts.storage_notice_failed', errorType: (error as Error).name });
    }
  }
}
