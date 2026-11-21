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
] as const;

const redactPaths = REDACTED_KEYS.flatMap((key) => [key, `*.${key}`, `headers["${key}"]`]);

export function createLogger(destination?: DestinationStream): Logger {
  const options = {
    level: process.env.LOG_LEVEL ?? 'info',
    base: { service: 'msq' },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: { paths: redactPaths, censor: '[redacted]' },
    formatters: { level: (label: string) => ({ level: label }) },
  };
  return destination ? pino(options, destination) : pino(options);
}

export const logger: Logger = createLogger();
