import type { Logger } from 'pino';

import { currentAccountContext, runInRequestScope, type AccountContext } from './db/context';
import { isTrackedError, recordError } from './error-log';
import { errorReference } from './error-reference';
import { AppError, toProblem, problemResponse } from './errors';
import { hostConfigFromEnv, hostDecision } from './host-guard';
import { negotiateLocale, type Locale } from './i18n/config';
import { logger as defaultLogger } from './logger';

/** Per-request context given to every API route handler. */
export interface ApiContext {
  requestId: string;
  locale: Locale;
}

export type RouteHandler<P> = (request: Request, routeContext: P) => Promise<Response>;
export type ApiHandler<P> = (request: Request, context: ApiContext, routeContext: P) => Promise<Response>;

export interface WithApiOptions {
  logger?: Logger;
  newRequestId?: () => string;
  /** Monotonic milliseconds, for durations only (not wall-clock time). */
  monotonicNow?: () => number;
}

const NO_STORE = 'private, no-store';

/** JSON success response. API responses are never cached by CDNs (architecture.md §8.7). */
export function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  headers.set('Cache-Control', NO_STORE);
  return new Response(JSON.stringify(body), { ...init, headers });
}

/**
 * Wraps a route handler (thin controller: parse → domain → respond): assigns a request id, negotiates the
 * error language, maps every thrown error to RFC 9457 problem+json, and writes one content-free log line.
 */
export function withApi<P = unknown>(
  route: string,
  handler: ApiHandler<P>,
  options: WithApiOptions = {},
): RouteHandler<P> {
  const log = options.logger ?? defaultLogger;
  const newRequestId = options.newRequestId ?? (() => crypto.randomUUID());
  const monotonicNow = options.monotonicNow ?? (() => performance.now());

  return async (request, routeContext) => {
    const started = monotonicNow();
    const context: ApiContext = {
      requestId: newRequestId(),
      locale: negotiateLocale(request.headers.get('accept-language')),
    };

    let response: Response;
    let code: string | undefined;
    let account: AccountContext | undefined;
    try {
      // CR-020 C1 (ADR-038 §1): a route on the wrong host answers 404 before anything else runs.
      const host = request.headers.get('host') ?? new URL(request.url).host;
      const { pathname } = new URL(request.url);
      if (hostDecision(hostConfigFromEnv(), host, pathname, request.method) === 'not_found') {
        throw new AppError('NOT_FOUND');
      }
      // CR-020 C1: one account-context scope per request; the session guard fills it (ADR-022 §2).
      response = await runInRequestScope(async () => {
        try {
          return await handler(request, context, routeContext);
        } catch (error) {
          account = currentAccountContext();
          throw error;
        }
      });
    } catch (error) {
      const problem = toProblem(error, { locale: context.locale, requestId: context.requestId });
      code = problem.code;
      if (problem.status >= 500) {
        // Error class and code only; messages may contain data and are not logged.
        log.error({
          event: 'http.error',
          route,
          requestId: context.requestId,
          code,
          errorType: errorType(error),
        });
      }
      if (isTrackedError(problem)) {
        // RULE-125: the user can quote the reference, and the Logs page finds the entry by it.
        problem.reference = errorReference(context.requestId);
        await recordError({
          action: route,
          code: problem.code,
          httpStatus: problem.status,
          reference: problem.reference,
          accountId: account?.accountId ?? null,
          userId: account?.userId ?? null,
        });
      }
      response = problemResponse(problem);
    }

    response.headers.set('X-Request-Id', context.requestId);
    log.info({
      event: 'http.request',
      route,
      requestId: context.requestId,
      status: response.status,
      code,
      durationMs: Math.round(monotonicNow() - started),
    });
    return response;
  };
}

function errorType(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
