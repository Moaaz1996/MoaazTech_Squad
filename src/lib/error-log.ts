import { currentAccountContext } from './db/context';
import type { ErrorCode } from './error-codes';
import { logger } from './logger';

/**
 * RULE-125 (ADR-033 §2): one entry of the Logs page. Ids and codes only: there is no field for a message, an address, a file
 * name or a query string, so no content can get in (EC-219).
 */
export interface ErrorEvent {
  /** What went wrong: a route (`POST /threads/{id}/messages`), a page (`page:/knowledge`) or a job (`job:reminder.fire`). */
  action: string;
  code: string;
  httpStatus: number | null;
  reference: string;
  accountId: string | null;
  userId: string | null;
}
export type ErrorSink = (event: ErrorEvent) => Promise<void>;

/** Errors of an AI provider that answer with a 4xx status, but are worth a look by the staff. */
const TRACKED: ReadonlySet<string> = new Set<ErrorCode>([
  'AI_KEY_REJECTED',
  'AI_OUT_OF_CREDIT',
  'AI_RATE_LIMITED',
]);
export function isTrackedError(problem: { status: number; code: string }): boolean {
  return problem.status >= 500 || TRACKED.has(problem.code);
}

/** The bundler may load this module more than once in a process; every copy must reach the same sink. */
const KEY = Symbol.for('msq.errorSink');
const shared = globalThis as Record<symbol, ErrorSink | undefined>;
export function setErrorSink(sink: ErrorSink | undefined): void {
  shared[KEY] = sink;
}

/** Writing the entry never makes the answer fail, and never holds it back for longer than this. */
const PATIENCE_MS = 1000;

export async function recordError(
  event: Omit<ErrorEvent, 'accountId' | 'userId'> & Partial<Pick<ErrorEvent, 'accountId' | 'userId'>>,
): Promise<void> {
  const sink = shared[KEY];
  if (!sink) return;
  const ctx = currentAccountContext();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const patience = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PATIENCE_MS);
  });
  const write = sink({
    accountId: ctx?.accountId ?? null,
    userId: ctx?.userId ?? null,
    ...event,
    action: event.action.replace(' /api/v1/', ' /').slice(0, 80),
  }).catch((error: unknown) => {
    logger.warn({
      event: 'error_log.write_failed',
      errorType: error instanceof Error ? error.name : typeof error,
    });
  });
  await Promise.race([write, patience]);
  clearTimeout(timer);
}
