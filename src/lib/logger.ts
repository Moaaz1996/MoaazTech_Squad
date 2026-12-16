import pino, { type DestinationStream, type Logger } from 'pino';

/**
 * Content-free structured logging (ADR-013, NFR-008). Log IDs and codes only:
 * `logger.info({ event, requestId, code, durationMs }, 'event')`. Never log message, document or KB text,
 * prompts, answers, e-mail addresses, file names or keys. The redaction list is a safety net, not a licence.
 */
export const REDACTED_KEYS = [
  'authorization',
  'cookie',
  'set-cookie',
  'apiKey',
  'api_key',
  'password',
  'token',
  'secret',
  'content',
  'text',
  'body',
  'prompt',
  'answer',
  'email',
  'filename',
  // CR-017 RULE-094 / NFR-025 (ADR-004 amendment §6d): one-time codes, the request fields that carry them and the
  // provider tokens minted on the server never reach a log line.
  'code',
  'otp',
  'currentPassword',
  'newPassword',
  'resetToken',
  'changeToken',
  'challengeToken',
  'reauthToken',
  'accessToken',
  'access_token',
  'refresh_token',
  'hashed_token',
  'token_hash',
  'email_otp',
  'email_data',
  // CR-018 (SEC-038): the confirm value of API-122 / API-128, the save token of API-124 / API-128 / API-129 and the
  // sealed copy of a pending save (it is never logged; this is the safety net).
  'confirmPassword',
  'saveToken',
  'pendingPassword',
  'pending_password',
  'sealedPassword',
] as const;

const redactPaths = REDACTED_KEYS.flatMap((key) => [key, `*.${key}`, `headers["${key}"]`]);

/**
 * `code` is also the field that carries a stable error code (`http.request`, `jobs.dead` …). Such values have the
 * error-code shape (capital letters, digits and underscores, starting with a letter), which a one-time code never
 * has; every other value under a redacted key is replaced (RULE-094).
 */
const ERROR_CODE_SHAPE = /^[A-Z][A-Z0-9_]{1,63}$/;

export function censor(value: unknown, path: string[]): unknown {
  const key = path[path.length - 1];
  if (key === 'code' && typeof value === 'string' && ERROR_CODE_SHAPE.test(value)) return value;
  if (key === 'code' && value === undefined) return value;
  return '[redacted]';
}

export function createLogger(destination?: DestinationStream): Logger {
  const options = {
    level: process.env.LOG_LEVEL ?? 'info',
    base: { service: 'msq' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: redactPaths, censor },
    formatters: { level: (label: string) => ({ level: label }) },
  };
  return destination ? pino(options, destination) : pino(options);
}

export const logger: Logger = createLogger();
