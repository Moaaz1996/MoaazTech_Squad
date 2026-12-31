import type { Keyring } from '@/lib/crypto/envelope';
import type { Db } from '@/lib/db/types';
import { logger } from '@/lib/logger';
import type { Clock } from '@/lib/time/clock';
import type { AiProvider } from '@/modules/privacy';

import {
  connectionsForCalls,
  keyForCall,
  ownConnectionId,
  setCallStatus,
  type CallConnection,
} from './call-connections';
import { baseUrlFor } from './language-models';
import { audioMinutePrice, insertUsage } from './metering';
import { classifyProviderError } from './provider-errors';

/**
 * Speech-to-text with the owner's own speech connection (ADR-008): Groq Whisper, OpenAI or any
 * OpenAI-compatible `/audio/transcriptions` endpoint. The key is revealed only here, per call. Call policy as
 * RULE-052: a rejected key marks the connection `invalid`, no credit marks it `out_of_credit` (no retry);
 * 429, timeouts, network and server errors are retried up to 3 times within 60 seconds; then the backup
 * speech connection is tried. Audio is sent and never stored by this adapter.
 */
export type SpeechFailure =
  | 'NO_SPEECH_CONNECTION'
  | 'AI_KEY_INVALID'
  | 'AI_OUT_OF_CREDIT'
  | 'AI_BUSY'
  | 'AI_REJECTED'
  /** The connection's provider has no transcription endpoint (Anthropic, Google, OpenRouter). */
  | 'SPEECH_NOT_SUPPORTED';

/** One sentence with its time, as far as the provider tells it (DEF-056). */
export interface SpeechSegment {
  start: number;
  end: number;
  text: string;
  noSpeechProb: number | null;
  avgLogprob: number | null;
}

export type SpeechOutcome =
  | {
      ok: true;
      text: string;
      language: string | null;
      durationSeconds: number | null;
      segments?: SpeechSegment[];
    }
  | { ok: false; code: SpeechFailure; retryAfterSeconds?: number };

export interface SpeechRequest {
  accountId: string;
  audio: Uint8Array;
  mimeType: string;
  filename: string;
  /** Language hint; null or 'auto' lets the model detect it (mixed meetings, EC-041). */
  language?: 'ar' | 'en' | null;
  /**
   * CR-015 (RULE-084): spelling hint sent as the provider's `prompt` field (Groq: at most 224 tokens, same language
   * as the audio). Built by the speech module for Arabic voice input only; never logged here.
   */
  prompt?: string | null;
  /** Metering label (ai_usage.job_kind, TD-033), e.g. voice_input, meeting_transcription. */
  jobKind?: string;
  /** Duration measured by the caller; used when the provider does not report one. */
  durationSeconds?: number;
}

export interface SpeechDeps {
  db: Db;
  keyring: Keyring;
  clock: Clock;
  fetch: typeof fetch;
  upstreamOrigin?: string;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  /** Retry policy (tests shorten it). */
  limits?: Partial<{ maxRetries: number; retryWindowMs: number; baseDelayMs: number; timeoutMs: number }>;
  onConnectionProblem?: (
    accountId: string,
    connection: { id: string; provider: string },
    status: 'invalid' | 'out_of_credit',
  ) => Promise<void>;
  /** After each metered transcription (budget alerts, RULE-054). */
  afterUsage?: (accountId: string) => Promise<void>;
}

/** Transcription model per provider (Whisper large v3 for Groq: the best Arabic accuracy it offers). */
export const SPEECH_MODELS: Partial<Record<AiProvider, string>> = {
  groq: 'whisper-large-v3',
  openai: 'whisper-1',
  openai_compatible: 'whisper-1',
};

const LANGUAGE_NAMES: Record<string, string> = { arabic: 'ar', english: 'en' };

type Attempt =
  | {
      kind: 'ok';
      text: string;
      language: string | null;
      duration: number | null;
      segments: SpeechSegment[];
    }
  | { kind: 'retry'; retryAfterMs?: number }
  | { kind: 'key_invalid' | 'no_credit' | 'rejected' };

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function segmentsOf(value: unknown): SpeechSegment[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((v: unknown) => {
    const s = (v ?? {}) as Record<string, unknown>;
    const start = num(s.start);
    const end = num(s.end);
    if (start === null || end === null || end < start || typeof s.text !== 'string') return [];
    return [
      { start, end, text: s.text, noSpeechProb: num(s.no_speech_prob), avgLogprob: num(s.avg_logprob) },
    ];
  });
}

export class SpeechGateway {
  private readonly limits: {
    maxRetries: number;
    retryWindowMs: number;
    baseDelayMs: number;
    timeoutMs: number;
  };

  constructor(private readonly deps: SpeechDeps) {
    this.limits = {
      maxRetries: 3,
      retryWindowMs: 60_000,
      baseDelayMs: 1_500,
      timeoutMs: 120_000,
      ...deps.limits,
    };
  }

  private async connections(accountId: string): Promise<CallConnection[]> {
    // A connection of the platform (ADR-045 §4) has no purpose: it writes speech down when its provider can.
    const rows = (await connectionsForCalls(this.deps.db, accountId)).filter((c) =>
      c.platformKey ? SPEECH_MODELS[c.provider as AiProvider] : c.purpose === 'speech',
    );
    return rows.sort((a, b) => (a.role === b.role ? 0 : a.role === 'primary' ? -1 : 1));
  }

  /** True when a speech connection exists (409 NO_SPEECH_CONNECTION otherwise). */
  async hasConnection(accountId: string): Promise<boolean> {
    return (await this.connections(accountId)).length > 0;
  }

  /** Provider of the speech connection used first (RULE-012 transfer notice). */
  async provider(accountId: string): Promise<AiProvider | null> {
    return ((await this.connections(accountId))[0]?.provider as AiProvider | undefined) ?? null;
  }

  async transcribe(request: SpeechRequest): Promise<SpeechOutcome> {
    const connections = await this.connections(request.accountId);
    if (connections.length === 0) return { ok: false, code: 'NO_SPEECH_CONNECTION' };
    let first: SpeechFailure | null = null;
    let retryAfterSeconds: number | undefined;
    for (const connection of connections) {
      if (connection.status !== 'active') {
        first ??= connection.status === 'invalid' ? 'AI_KEY_INVALID' : 'AI_OUT_OF_CREDIT';
        continue;
      }
      const model = SPEECH_MODELS[connection.provider as AiProvider];
      if (!model) {
        first ??= 'SPEECH_NOT_SUPPORTED';
        continue;
      }
      const apiKey = await keyForCall(this.deps.db, this.deps.keyring, connection);
      const outcome = await this.withRetries(request, connection, model, apiKey);
      if (outcome.kind === 'ok') {
        await this.meter(request, connection, model, outcome.duration);
        return {
          ok: true,
          text: outcome.text,
          language: outcome.language,
          durationSeconds: outcome.duration,
          segments: outcome.segments,
        };
      }
      if (outcome.kind === 'key_invalid' || outcome.kind === 'no_credit') {
        await this.mark(connection, outcome.kind === 'key_invalid' ? 'invalid' : 'out_of_credit');
        first ??= outcome.kind === 'key_invalid' ? 'AI_KEY_INVALID' : 'AI_OUT_OF_CREDIT';
      } else if (outcome.kind === 'retry') {
        first ??= 'AI_BUSY';
        retryAfterSeconds = outcome.retryAfterMs ? Math.ceil(outcome.retryAfterMs / 1000) : 30;
      } else first ??= 'AI_REJECTED';
    }
    return { ok: false, code: first ?? 'NO_SPEECH_CONNECTION', retryAfterSeconds };
  }

  /**
   * TD-033: one ai_usage row per transcription with its audio seconds (rounded up) and the estimated cost from
   * the owner's per-minute price, so speech counts in the dashboard and in a USD budget.
   */
  private async meter(
    request: SpeechRequest,
    connection: CallConnection,
    model: string,
    reported: number | null,
  ): Promise<void> {
    const seconds = Math.ceil(reported ?? request.durationSeconds ?? 0);
    if (seconds <= 0) return;
    const { db, clock } = this.deps;
    const perMinute = await audioMinutePrice(db, request.accountId, ownConnectionId(connection), model);
    await insertUsage(db, {
      accountId: request.accountId,
      agentId: null,
      connectionId: ownConnectionId(connection),
      jobKind: request.jobKind ?? 'speech',
      modelId: model,
      tokensIn: 0,
      tokensOut: 0,
      audioSeconds: seconds,
      costMicros: Math.round((seconds * perMinute) / 60),
      now: clock.now(),
    });
    await this.deps
      .afterUsage?.(request.accountId)
      .catch(() => logger.warn({ event: 'ai.budget_check_failed' }));
  }

  private async mark(connection: CallConnection, status: 'invalid' | 'out_of_credit'): Promise<void> {
    await setCallStatus(this.deps.db, connection, status);
    logger.warn({ event: 'ai.speech_connection_disabled', connectionId: connection.id, status });
    await this.deps
      .onConnectionProblem?.(
        connection.account_id,
        { id: connection.id, provider: connection.provider },
        status,
      )
      .catch(() => logger.warn({ event: 'ai.connection_alert_failed', connectionId: connection.id }));
  }

  private async withRetries(
    request: SpeechRequest,
    connection: CallConnection,
    model: string,
    apiKey: string,
  ): Promise<Attempt> {
    const sleep = this.deps.sleep ?? defaultSleep;
    const random = this.deps.random ?? Math.random;
    const started = this.deps.clock.now().getTime();
    let outcome: Attempt = { kind: 'retry' };
    for (let retry = 0; retry <= this.limits.maxRetries; retry++) {
      if (retry > 0) {
        const backoff = this.limits.baseDelayMs * 2 ** (retry - 1) * (0.5 + random() * 0.5);
        const delay = Math.max(backoff, outcome.kind === 'retry' ? (outcome.retryAfterMs ?? 0) : 0);
        if (this.deps.clock.now().getTime() - started + delay >= this.limits.retryWindowMs) break;
        await sleep(delay);
      }
      outcome = await this.attempt(request, connection, model, apiKey);
      if (outcome.kind !== 'retry') return outcome;
    }
    return outcome;
  }

  private async attempt(
    request: SpeechRequest,
    connection: CallConnection,
    model: string,
    apiKey: string,
  ): Promise<Attempt> {
    const base = baseUrlFor(
      { provider: connection.provider as AiProvider, baseUrl: connection.base_url },
      this.deps.upstreamOrigin,
    );
    const form = new FormData();
    form.set('file', new Blob([request.audio as BlobPart], { type: request.mimeType }), request.filename);
    form.set('model', model);
    form.set('response_format', 'verbose_json');
    form.set('temperature', '0');
    if (request.language) form.set('language', request.language);
    if (request.prompt) form.set('prompt', request.prompt);
    let res: Response;
    try {
      res = await this.deps.fetch(`${base}/audio/transcriptions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(this.limits.timeoutMs),
        cache: 'no-store',
      });
    } catch {
      return { kind: 'retry' };
    }
    if (res.ok) {
      const body = (await res.json().catch(() => ({}))) as {
        text?: unknown;
        language?: unknown;
        duration?: unknown;
        segments?: unknown;
      };
      const language = typeof body.language === 'string' ? body.language.toLowerCase() : null;
      return {
        kind: 'ok',
        text: typeof body.text === 'string' ? body.text.trim() : '',
        language: language ? (LANGUAGE_NAMES[language] ?? language.slice(0, 10)) : null,
        duration: typeof body.duration === 'number' && Number.isFinite(body.duration) ? body.duration : null,
        segments: segmentsOf(body.segments),
      };
    }
    // DEF-021: shared classification; a Groq rate limit whose message links the billing page is not "no credit".
    const body = await res.text().catch(() => '');
    const headers: Record<string, string> = {};
    res.headers.forEach((value, name) => {
      headers[name] = value;
    });
    const classified = classifyProviderError({ status: res.status, body, headers });
    if (classified.failure === 'key_invalid') return { kind: 'key_invalid' };
    if (classified.failure === 'no_credit') return { kind: 'no_credit' };
    if (classified.failure === 'rate_limited' || classified.failure === 'retryable') {
      return { kind: 'retry', retryAfterMs: classified.retryAfterMs };
    }
    return { kind: 'rejected' };
  }
}
