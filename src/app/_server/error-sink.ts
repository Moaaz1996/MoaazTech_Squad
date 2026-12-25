import type { ErrorSink } from '@/lib/error-log';
import type { GlobalDb } from '@/lib/db/types';
import type { Clock } from '@/lib/time/clock';

/** Writes one error for the Logs page, in its own short transaction (RULE-125, ADR-033 §2). */
export function errorSink(db: GlobalDb, clock: Clock): ErrorSink {
  return async (e) => {
    await db.query(
      `insert into ops.error_event (occurred_at, account_id, user_id, action, error_code, http_status, reference)
       values ($1, $2, $3, $4, $5, $6, $7)`,
      [clock.now(), e.accountId, e.userId, e.action, e.code, e.httpStatus, e.reference],
    );
  };
}
