import { describe, expect, it } from 'vitest';

import { classifyProviderError, parseDuration, retryAfterMs } from './provider-errors';

/**
 * DEF-020 / DEF-021 (RULE-052): provider error bodies as each provider documents them. Organisation ids and
 * model names are shortened; the shapes and wording are kept.
 */
const GROQ_413_TOO_LARGE = {
  error: {
    message:
      'Request too large for model `openai/gpt-oss-120b` in organization `org_x` service tier `on_demand` on tokens per minute (TPM): Limit 8000, Requested 11234, please reduce your message size and try again. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing',
    type: 'tokens',
    code: 'rate_limit_exceeded',
  },
};
const GROQ_429_TPM = {
  error: {
    message:
      'Rate limit reached for model `qwen/qwen3-32b` in organization `org_x` service tier `on_demand` on tokens per minute (TPM): Limit 6000, Used 5120, Requested 2210. Please try again in 13.3s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing',
    type: 'tokens',
    code: 'rate_limit_exceeded',
  },
};
const GROQ_429_TPD = {
  error: {
    message:
      'Rate limit reached for model `openai/gpt-oss-120b` in organization `org_x` service tier `on_demand` on tokens per day (TPD): Limit 200000, Used 199500, Requested 2100. Please try again in 11m26.4s. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing',
    type: 'tokens',
    code: 'rate_limit_exceeded',
  },
};
const GROQ_429_DOCS = { error: { message: 'Rate limit exceeded', type: 'rate_limit_error', code: 429 } };
const OPENAI_INSUFFICIENT_QUOTA = {
  error: {
    message:
      'You exceeded your current quota, please check your plan and billing details. For more information on this error, read the docs: https://platform.openai.com/docs/guides/error-codes/api-errors.',
    type: 'insufficient_quota',
    param: null,
    code: 'insufficient_quota',
  },
};
const OPENAI_429_RPM = {
  error: {
    message:
      'Rate limit reached for gpt-4o-mini in organization org-x on requests per min (RPM): Limit 3, Used 3, Requested 1. Please try again in 20s.',
    type: 'requests',
    code: 'rate_limit_exceeded',
  },
};
const OPENAI_429_TOO_LARGE = {
  error: {
    message:
      'Request too large for gpt-4o in organization org-x on tokens per min (TPM): Limit 30000, Requested 45012. The input or output tokens must be reduced in order to run successfully.',
    type: 'tokens',
    code: 'rate_limit_exceeded',
  },
};
const OPENAI_400_CONTEXT = {
  error: {
    message:
      "This model's maximum context length is 8192 tokens. However, your messages resulted in 9001 tokens.",
    type: 'invalid_request_error',
    code: 'context_length_exceeded',
  },
};
const ANTHROPIC_400_CREDIT = {
  type: 'error',
  error: {
    type: 'invalid_request_error',
    message:
      'Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.',
  },
};
const ANTHROPIC_402 = { type: 'error', error: { type: 'billing_error', message: 'Billing issue.' } };
const ANTHROPIC_413 = {
  type: 'error',
  error: { type: 'request_too_large', message: 'Request exceeds the maximum size' },
};
const ANTHROPIC_429 = {
  type: 'error',
  error: {
    type: 'rate_limit_error',
    message: 'This request would exceed the rate limit for your organization.',
  },
};
const ANTHROPIC_529 = { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } };
const GEMINI_429_FREE_TIER = {
  error: {
    code: 429,
    message:
      'You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 250',
    status: 'RESOURCE_EXHAUSTED',
    details: [
      {
        '@type': 'type.googleapis.com/google.rpc.QuotaFailure',
        violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }],
      },
      { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '34s' },
    ],
  },
};
const GEMINI_402 = {
  error: { code: 402, message: 'Your Prepay credit balance is depleted.', status: 'RESOURCE_EXHAUSTED' },
};
const GEMINI_400_BAD_KEY = {
  error: {
    code: 400,
    message: 'API key not valid. Please pass a valid API key.',
    status: 'INVALID_ARGUMENT',
    details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }],
  },
};
const GEMINI_400_TOO_LONG = {
  error: {
    code: 400,
    message: 'The input token count (1200000) exceeds the maximum number of tokens allowed (1048576).',
    status: 'INVALID_ARGUMENT',
  },
};
const OPENROUTER_402 = {
  error: { code: 402, message: 'Insufficient credits. Add more using https://openrouter.ai/credits' },
};
const OPENROUTER_403_MODERATION = {
  error: {
    code: 403,
    message: 'Your chosen model requires moderation and your input was flagged',
    metadata: { reasons: ['x'] },
  },
};
const OPENROUTER_429_FREE = {
  error: {
    code: 429,
    message: 'Rate limit exceeded: free-models-per-day.',
    metadata: { error_type: 'rate_limit_exceeded' },
  },
};

const c = (status: number | undefined, body: unknown, headers?: Record<string, string>) =>
  classifyProviderError({ status, body: JSON.stringify(body), headers });

describe('DEF-020 DEF-021 RULE-052 provider error classification', () => {
  it('DEF-020 Groq 413 "Request too large" (TPM) is AI_REQUEST_TOO_LARGE, never credit or busy', () => {
    expect(c(413, GROQ_413_TOO_LARGE)).toEqual({ failure: 'too_large' });
    expect(
      c(413, { error: { message: 'Request body too large', type: 'invalid_request_error', code: 413 } }),
    ).toEqual({
      failure: 'too_large',
    });
  });

  it('DEF-021 Groq 429 TPM/TPD limits are rate limits even though the message links the billing page', () => {
    expect(c(429, GROQ_429_TPM, { 'retry-after': '14' })).toEqual({
      failure: 'rate_limited',
      retryAfterMs: 14_000,
    });
    expect(c(429, GROQ_429_TPM)).toEqual({ failure: 'rate_limited', retryAfterMs: 13_300 });
    expect(c(429, GROQ_429_TPD)).toEqual({ failure: 'rate_limited', retryAfterMs: 686_400 });
    expect(c(429, GROQ_429_DOCS)).toEqual({ failure: 'rate_limited' });
  });

  it('DEF-021 OpenAI: insufficient_quota is no credit; RPM is a rate limit; a request over TPM is too large', () => {
    expect(c(429, OPENAI_INSUFFICIENT_QUOTA)).toEqual({ failure: 'no_credit' });
    expect(c(429, OPENAI_429_RPM, { 'retry-after-ms': '19500' })).toEqual({
      failure: 'rate_limited',
      retryAfterMs: 19_500,
    });
    expect(c(429, OPENAI_429_TOO_LARGE)).toEqual({ failure: 'too_large' });
    expect(c(400, OPENAI_400_CONTEXT)).toEqual({ failure: 'too_large' });
  });

  it('DEF-021 Anthropic: billing is no credit, 413 too large, 429 rate limit, 529 busy', () => {
    expect(c(400, ANTHROPIC_400_CREDIT)).toEqual({ failure: 'no_credit' });
    expect(c(402, ANTHROPIC_402)).toEqual({ failure: 'no_credit' });
    expect(c(413, ANTHROPIC_413)).toEqual({ failure: 'too_large' });
    expect(c(429, ANTHROPIC_429, { 'retry-after': '25' })).toEqual({
      failure: 'rate_limited',
      retryAfterMs: 25_000,
    });
    expect(c(529, ANTHROPIC_529)).toEqual({ failure: 'retryable' });
  });

  it('DEF-021 Gemini: the free tier quota 429 is a rate limit (RetryInfo); 402 is no credit; bad key; too long', () => {
    expect(c(429, GEMINI_429_FREE_TIER)).toEqual({ failure: 'rate_limited', retryAfterMs: 34_000 });
    expect(c(402, GEMINI_402)).toEqual({ failure: 'no_credit' });
    expect(c(400, GEMINI_400_BAD_KEY)).toEqual({ failure: 'key_invalid' });
    expect(c(400, GEMINI_400_TOO_LONG)).toEqual({ failure: 'too_large' });
  });

  it('DEF-021 OpenRouter: 402 no credit, 403 moderation is not a bad key, free-model daily limit is a rate limit', () => {
    expect(c(402, OPENROUTER_402)).toEqual({ failure: 'no_credit' });
    expect(c(403, OPENROUTER_403_MODERATION)).toEqual({ failure: 'rejected' });
    expect(c(403, { error: { message: 'Forbidden' } })).toEqual({ failure: 'key_invalid' });
    expect(c(429, OPENROUTER_429_FREE)).toEqual({ failure: 'rate_limited' });
    expect(c(502, { error: { code: 502, message: 'model down' } })).toEqual({ failure: 'retryable' });
  });

  it('RULE-052 other statuses: 401 invalid key, 408/498/5xx busy, other 4xx rejected', () => {
    expect(c(401, {})).toEqual({ failure: 'key_invalid' });
    expect(c(408, {})).toEqual({ failure: 'retryable' });
    expect(c(498, {})).toEqual({ failure: 'retryable' });
    expect(c(503, {}, { 'retry-after': '3' })).toEqual({ failure: 'retryable', retryAfterMs: 3000 });
    expect(c(400, { error: { message: 'bad parameter' } })).toEqual({ failure: 'rejected' });
    expect(c(404, {})).toEqual({ failure: 'rejected' });
  });

  it('DEF-021 errors inside a stream (no status) are classified by their body', () => {
    expect(classifyProviderError({ status: undefined, body: GROQ_429_TPM.error })).toMatchObject({
      failure: 'rate_limited',
    });
    expect(
      classifyProviderError({ status: undefined, body: { code: 'billing_error', message: 'x' } }),
    ).toEqual({
      failure: 'no_credit',
    });
    expect(classifyProviderError({ status: undefined, body: OPENAI_400_CONTEXT.error })).toEqual({
      failure: 'too_large',
    });
    expect(classifyProviderError({ status: undefined, body: undefined })).toEqual({ failure: 'retryable' });
    expect(classifyProviderError({ status: undefined, body: { message: 'socket hang up' } })).toEqual({
      failure: 'retryable',
    });
  });

  it('parses provider durations and retry headers', () => {
    expect(parseDuration('1m26.4s')).toBe(86_400);
    expect(parseDuration('520ms')).toBe(520);
    expect(parseDuration('2h')).toBe(7_200_000);
    expect(parseDuration('soon')).toBeNull();
    expect(retryAfterMs({ status: 429, headers: { 'Retry-After': '2' } })).toBe(2000);
    expect(retryAfterMs({ status: 429, headers: { 'retry-after': 'garbage' } })).toBeUndefined();
    const now = new Date('2026-11-30T10:00:00Z');
    const future = new Date('2026-11-30T10:01:00Z').toUTCString();
    expect(retryAfterMs({ status: 429, headers: { 'retry-after': future }, now })).toBe(60_000);
  });
});
