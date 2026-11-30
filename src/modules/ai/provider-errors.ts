/**
 * Provider error classification (RULE-052; DEF-020, DEF-021). One place maps a provider's HTTP status, error
 * body and headers to what the app does next. Based on each provider's documented error shapes:
 *
 *  - Groq (OpenAI-compatible): 413 `Request Entity Too Large`; 429 `rate_limit_exceeded` for RPM/RPD/TPM/TPD
 *    with `retry-after` (seconds). Its 413/429 messages end with "Upgrade to Dev Tier … /settings/billing",
 *    so the word "billing" alone never means "no credit" (the DEF-021 cause). 498 = flex capacity (busy).
 *  - OpenAI: 429 `insufficient_quota` (billing) vs 429 `rate_limit_exceeded` ("Rate limit reached … TPM …
 *    Please try again in 1.2s", or "Request too large … TPM" when one request exceeds the per-minute limit);
 *    400 `context_length_exceeded`; `retry-after-ms` / `retry-after` headers.
 *  - Anthropic: 402 `billing_error`; 400 `invalid_request_error` "Your credit balance is too low";
 *    413 `request_too_large`; 429 `rate_limit_error` with `retry-after`; 529 `overloaded_error`.
 *  - Gemini: 429 `RESOURCE_EXHAUSTED` (rate limits and the free tier's daily quota, even when its message
 *    mentions "plan and billing details") with a `RetryInfo.retryDelay`; 402 prepay credit depleted;
 *    400 `API_KEY_INVALID`; 400 "input token count … exceeds the maximum".
 *  - OpenRouter: 402 insufficient credits; 403 moderation / guardrail block (not a bad key); 429 rate limit
 *    (including the free models' daily limit); 408, 502, 503 busy.
 */
export type ProviderFailure =
  'key_invalid' | 'no_credit' | 'rate_limited' | 'too_large' | 'retryable' | 'rejected';

export interface ProviderErrorInput {
  /** HTTP status; undefined for errors inside a stream or without a response. */
  status: number | undefined;
  /** Response body: raw text or parsed JSON. */
  body?: unknown;
  headers?: Record<string, string | undefined>;
  /** Current time, to read a `retry-after` given as an HTTP date (seconds are read without it). */
  now?: Date;
}

export interface ClassifiedError {
  failure: ProviderFailure;
  /** How long the provider asks us to wait, when it says so. */
  retryAfterMs?: number;
}

const TOO_LARGE =
  /request too large|request_too_large|request entity too large|request body too large|reduce your message size|context_length_exceeded|maximum context length|context window|prompt is too long|input token count.{0,40}exceeds|exceeds the maximum number of tokens|too many (input )?tokens/u;

/** Explicit billing / balance errors only. "billing" alone is not enough (Groq links its billing page). */
const NO_CREDIT_TEXT =
  /insufficient[_ ](quota|credits?|balance|funds)|credit balance is too low|out of credits|not enough credits|prepay credit|payment required|billing_error|billing hard limit|billing_not_active|account is not active/u;

const NO_CREDIT_CODES = new Set([
  'insufficient_quota',
  'billing_error',
  'billing_not_active',
  'payment_required',
  'insufficient_credits',
]);

const RATE_LIMIT_TEXT =
  /rate[_ ]limit|tokens per (minute|day)|requests per (minute|day)|\((tpm|tpd|rpm|rpd|itpm|otpm)\)|resource_exhausted|too many requests|quota[_ ]exceeded|free-models-per-day|try again in/u;

const BAD_KEY_TEXT = /api_key_invalid|api key not valid|invalid api key|invalid x-api-key|incorrect api key/u;

const MODERATION_TEXT = /moderation|flagged|guardrail/u;

interface ErrorFields {
  text: string;
  codes: string[];
  geminiRetryDelay: string | null;
}

function fields(body: unknown): ErrorFields {
  let parsed: unknown = body;
  if (typeof body === 'string') {
    try {
      parsed = JSON.parse(body);
    } catch {
      parsed = null;
    }
  }
  const text = (typeof body === 'string' ? body : JSON.stringify(body ?? '')).toLowerCase();
  const codes: string[] = [];
  let geminiRetryDelay: string | null = null;
  const root = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : {};
  const error =
    typeof root.error === 'object' && root.error !== null ? (root.error as Record<string, unknown>) : root;
  for (const key of ['code', 'type', 'status']) {
    const value = error[key];
    if (typeof value === 'string') codes.push(value.toLowerCase());
  }
  const metadata = error.metadata as Record<string, unknown> | undefined;
  if (typeof metadata?.error_type === 'string') codes.push(metadata.error_type.toLowerCase());
  if (Array.isArray(error.details)) {
    for (const detail of error.details as Record<string, unknown>[]) {
      if (typeof detail?.retryDelay === 'string') geminiRetryDelay = detail.retryDelay;
      if (typeof detail?.reason === 'string') codes.push(detail.reason.toLowerCase());
    }
  }
  return { text, codes, geminiRetryDelay };
}

/** "1m26.4s", "7.66s", "520ms", "2h" → milliseconds; null when it is not a duration. */
export function parseDuration(value: string): number | null {
  const trimmed = value.trim().toLowerCase();
  if (!/^(\d+(\.\d+)?(h|ms|m|s))+$/u.test(trimmed)) return null;
  let total = 0;
  for (const [, amount, unit] of trimmed.matchAll(/(\d+(?:\.\d+)?)(h|ms|m|s)/gu)) {
    const n = Number(amount);
    total += unit === 'h' ? n * 3_600_000 : unit === 'm' ? n * 60_000 : unit === 's' ? n * 1000 : n;
  }
  return Math.round(total);
}

function headerValue(headers: ProviderErrorInput['headers'], name: string): string | undefined {
  if (!headers) return undefined;
  const found = Object.entries(headers).find(([key]) => key.toLowerCase() === name);
  return found?.[1];
}

/** The wait the provider asks for: headers first, then Gemini's RetryInfo, then "try again in …". */
export function retryAfterMs(input: ProviderErrorInput, parsed?: ErrorFields): number | undefined {
  const ms = Number(headerValue(input.headers, 'retry-after-ms'));
  if (Number.isFinite(ms) && ms > 0) return Math.round(ms);
  const raw = headerValue(input.headers, 'retry-after');
  if (raw) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds * 1000);
    const date = Date.parse(raw);
    if (input.now && Number.isFinite(date)) {
      const wait = date - input.now.getTime();
      if (wait > 0) return wait;
    }
  }
  const f = parsed ?? fields(input.body);
  if (f.geminiRetryDelay) {
    const delay = parseDuration(f.geminiRetryDelay);
    if (delay && delay > 0) return delay;
  }
  const said = /try again in ((?:\d+(?:\.\d+)?(?:h|ms|m|s))+)/u.exec(f.text);
  if (said?.[1]) {
    const delay = parseDuration(said[1]);
    if (delay && delay > 0) return delay;
  }
  return undefined;
}

function noCredit(f: ErrorFields): boolean {
  return f.codes.some((c) => NO_CREDIT_CODES.has(c)) || NO_CREDIT_TEXT.test(f.text);
}

function tooLarge(f: ErrorFields): boolean {
  return TOO_LARGE.test(f.text);
}

/** Maps one failed provider response (or an error inside a stream) to the RULE-052 failure class. */
export function classifyProviderError(input: ProviderErrorInput): ClassifiedError {
  const f = fields(input.body);
  const status = input.status;
  const wait = () => {
    const ms = retryAfterMs(input, f);
    return ms === undefined ? {} : { retryAfterMs: ms };
  };

  if (status === undefined) {
    // Errors inside a 200 stream (OpenRouter, Anthropic, OpenAI-compatible) or without a response.
    if (f.text === '""' || f.text === '') return { failure: 'retryable' };
    if (tooLarge(f)) return { failure: 'too_large' };
    if (noCredit(f)) return { failure: 'no_credit' };
    if (RATE_LIMIT_TEXT.test(f.text)) return { failure: 'rate_limited', ...wait() };
    return { failure: 'retryable', ...wait() };
  }
  if (status === 401) return { failure: 'key_invalid' };
  if (status === 403) {
    // OpenRouter 403 = moderation or guardrail block: this request is refused, the key is fine.
    return MODERATION_TEXT.test(f.text) ? { failure: 'rejected' } : { failure: 'key_invalid' };
  }
  if (status === 402) return { failure: 'no_credit' };
  if (status === 413) return { failure: 'too_large' };
  if (status === 429) {
    if (tooLarge(f)) return { failure: 'too_large' }; // OpenAI/Groq "Request too large … TPM"
    if (noCredit(f)) return { failure: 'no_credit' }; // OpenAI insufficient_quota
    return { failure: 'rate_limited', ...wait() }; // RPM/RPD/TPM/TPD, Gemini RESOURCE_EXHAUSTED
  }
  if (status === 408 || status === 498 || status >= 500) return { failure: 'retryable', ...wait() };
  if (status === 400 || status === 422) {
    if (tooLarge(f)) return { failure: 'too_large' };
    if (noCredit(f)) return { failure: 'no_credit' }; // Anthropic "credit balance is too low"
    if (BAD_KEY_TEXT.test(f.text)) return { failure: 'key_invalid' }; // Gemini API_KEY_INVALID
  }
  return { failure: 'rejected' };
}
