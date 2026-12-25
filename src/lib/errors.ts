import { ERROR_DEFINITIONS, isErrorCode, type ErrorCode } from './error-codes';
import type { Locale } from './i18n/config';
import { messagesFor } from './i18n/messages';

export { ERROR_CODES, ERROR_DEFINITIONS, isErrorCode, type ErrorCode } from './error-codes';

/** Base URI for problem `type` values (RFC 9457 §3.1.1); the path is the code in kebab case. */
export const PROBLEM_TYPE_BASE = 'https://msq.example/problems/';
export const PROBLEM_CONTENT_TYPE = 'application/problem+json';

export interface FieldError {
  field: string;
  message: string;
}

/** RFC 9457 problem details with the extension members defined in openapi.yaml `Problem`. */
export interface Problem {
  type: string;
  title: string;
  status: number;
  code: ErrorCode;
  detail?: string;
  instance?: string;
  rule?: string;
  requestId?: string;
  /** RULE-125: only when the error is in the Logs page. */
  reference?: string;
  errors?: FieldError[];
  retryAfterSeconds?: number;
  [extension: string]: unknown;
}

export type ProblemDetailKey = keyof ReturnType<typeof messagesFor>['problemDetails'];

export interface AppErrorOptions {
  /** Business rule behind the error; defaults to the rule registered for the code. */
  rule?: string;
  /** Safe, non-content detail for the client. Never include user content, secrets or stack traces. */
  detail?: string;
  /**
   * A detail from the message catalog (`problemDetails.<key>`), written in the request's language with `{name}`
   * placeholders filled from `params` (CR-008: the storage limit in MB). Takes precedence over `detail`.
   */
  localizedDetail?: { key: ProblemDetailKey; params?: Record<string, string | number> };
  fieldErrors?: FieldError[];
  retryAfterSeconds?: number;
  /** Extra problem members documented in openapi.yaml (e.g. confirmToken, agents, candidates). */
  extensions?: Record<string, unknown>;
  cause?: unknown;
}

/** Typed application error. One handler (toProblem) maps it to RFC 9457 (project-structure.md §2). */
export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly rule: string | undefined;
  readonly detail: string | undefined;
  readonly localizedDetail: AppErrorOptions['localizedDetail'];
  readonly fieldErrors: FieldError[] | undefined;
  readonly retryAfterSeconds: number | undefined;
  readonly extensions: Record<string, unknown> | undefined;

  constructor(code: ErrorCode, options: AppErrorOptions = {}) {
    super(code, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'AppError';
    const definition: { status: number; rule?: string } = ERROR_DEFINITIONS[code];
    this.code = code;
    this.status = definition.status;
    this.rule = options.rule ?? definition.rule;
    this.detail = options.detail;
    this.localizedDetail = options.localizedDetail;
    this.fieldErrors = options.fieldErrors;
    this.retryAfterSeconds = options.retryAfterSeconds;
    this.extensions = options.extensions;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export function problemTypeFor(code: ErrorCode): string {
  return `${PROBLEM_TYPE_BASE}${code.toLowerCase().replaceAll('_', '-')}`;
}

export interface ProblemContext {
  locale: Locale;
  requestId?: string;
  instance?: string;
}

/**
 * SEC-045 (RULE-062, RULE-093): the database refuses a new row of a category that "Delete everything" is still
 * removing (trigger `app.reject_write_while_deleting`: SQLSTATE P0001, message ACCOUNT_DELETING). That is a state
 * conflict that ends within minutes (at most a running job's lock), not a server fault.
 */
function isDeletingRefusal(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return code === 'P0001' && message === 'ACCOUNT_DELETING';
}

/**
 * CR-020 C2b: a definer function or trigger of the database refuses with SQLSTATE P0001 and the API's own error code as
 * its message (`OWNER_PROTECTED`, `SEAT_LIMIT_REACHED`, `FORBIDDEN` …).
 */
export function databaseRefusal(error: unknown): ErrorCode | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return code === 'P0001' && typeof message === 'string' && isErrorCode(message) ? message : undefined;
}

function fromDatabase(error: unknown): AppError {
  if (isDeletingRefusal(error)) return new AppError('CONFLICT', { rule: 'RULE-093' });
  const refusal = databaseRefusal(error);
  return refusal ? new AppError(refusal) : new AppError('INTERNAL_ERROR');
}

/**
 * Maps any thrown value to a problem object. Unknown errors become INTERNAL_ERROR with no internal
 * details, so stack traces and messages never reach the client.
 */
export function toProblem(error: unknown, context: ProblemContext): Problem {
  const appError = isAppError(error) ? error : fromDatabase(error);
  const problem: Problem = {
    ...appError.extensions,
    type: problemTypeFor(appError.code),
    title: messagesFor(context.locale).errors[appError.code],
    status: appError.status,
    code: appError.code,
  };
  if (appError.localizedDetail !== undefined) {
    const { key, params = {} } = appError.localizedDetail;
    problem.detail = messagesFor(context.locale).problemDetails[key].replace(
      /\{(\w+)\}/g,
      (match, name: string) => (params[name] === undefined ? match : String(params[name])),
    );
  } else if (appError.detail !== undefined) problem.detail = appError.detail;
  if (context.instance !== undefined) problem.instance = context.instance;
  if (appError.rule !== undefined) problem.rule = appError.rule;
  if (context.requestId !== undefined) problem.requestId = context.requestId;
  if (appError.fieldErrors !== undefined && appError.fieldErrors.length > 0)
    problem.errors = appError.fieldErrors;
  if (appError.retryAfterSeconds !== undefined) problem.retryAfterSeconds = appError.retryAfterSeconds;
  return problem;
}

/** Builds the HTTP response for a problem: problem+json, no caching, Retry-After when relevant. */
export function problemResponse(problem: Problem, headers: HeadersInit = {}): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Content-Type', PROBLEM_CONTENT_TYPE);
  responseHeaders.set('Cache-Control', 'private, no-store');
  if (problem.retryAfterSeconds !== undefined) {
    responseHeaders.set('Retry-After', String(problem.retryAfterSeconds));
  }
  return new Response(JSON.stringify(problem), { status: problem.status, headers: responseHeaders });
}
