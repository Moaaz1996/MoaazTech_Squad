import type { Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { Clock } from '@/lib/time/clock';

import * as repo from './repo';

export interface TransferAck {
  provider: string;
  noticeVersion: number;
  acknowledgedAt: string;
}

function toApi(row: repo.TransferAckRow): TransferAck {
  return {
    provider: row.provider,
    noticeVersion: Number(row.notice_version),
    acknowledgedAt: new Date(row.acknowledged_at).toISOString(),
  };
}

/**
 * RULE-012: the data-transfer notice must be acknowledged per provider and per notice version before the
 * provider is connected (and before the first document upload, knowledge slice).
 */
export class TransferNoticeService {
  constructor(private readonly deps: { db: Db; clock: Clock; currentNoticeVersion: number }) {}

  get currentNoticeVersion(): number {
    return this.deps.currentNoticeVersion;
  }

  async list(accountId: string): Promise<TransferAck[]> {
    return (await repo.listAcks(this.deps.db, accountId)).map(toApi);
  }

  async acknowledge(accountId: string, provider: string, noticeVersion: number): Promise<TransferAck> {
    if (noticeVersion !== this.deps.currentNoticeVersion) {
      throw new AppError('VALIDATION_FAILED', {
        rule: 'RULE-012',
        fieldErrors: [{ field: 'noticeVersion', message: 'Not the current notice version.' }],
      });
    }
    const row = await repo.insertAck(this.deps.db, {
      accountId,
      provider,
      noticeVersion,
      at: this.deps.clock.now(),
    });
    return toApi(row);
  }

  async assertAcknowledged(accountId: string, provider: string): Promise<void> {
    if (!(await repo.hasAck(this.deps.db, accountId, provider, this.deps.currentNoticeVersion))) {
      throw new AppError('TRANSFER_NOTICE_REQUIRED');
    }
  }
}
