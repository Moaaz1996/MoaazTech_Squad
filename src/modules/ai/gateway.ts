import {
  APICallError,
  isStepCount,
  StreamProviderError,
  streamText,
  type ModelMessage,
  type ToolSet,
} from 'ai';

import type { Keyring } from '@/lib/crypto/envelope';
import type { Db } from '@/lib/db/types';
import { logger } from '@/lib/logger';
import type { Clock } from '@/lib/time/clock';
import type { AiProvider } from '@/modules/privacy';

import {
  cachedModels,
  cacheModels,
  connectionsForCalls,
  keyForCall,
  ownConnectionId,
  setCallStatus,
  type CallConnection,
} from './call-connections';
import { contextBudget, type ContextBudget } from './context-budget';
import { createLanguageModel, REPORTED_COST_KEY, type ModelFactory, type ModelHttp } from './language-models';
import { insertUsage, monthlyTokensUsedUp } from './metering';
import { chatModels, defaultModels, pickDefaultModel, toolSupport } from './model-catalog';
import { fetchModels, type ModelInfo } from './models';
import { classifyProviderError, type ProviderFailure } from './provider-errors';
import { providerSearchTool, supportsProviderSearch, type ProviderSearch } from './provider-search';
import { canReadImages } from './vision';

/**
 * ModelGateway (ADR-010): the one place AI calls are made. It resolves the connection and model, streams the
 * reply, applies the RULE-052 call policy and meters every call into `ai_usage`.
 *
 * Call policy (RULE-052, EC-014..EC-017; error classes in provider-errors.ts):
 *  - invalid or revoked key (401/403) → the connection is marked `invalid`, no retry; later calls skip it;
 *  - out of credit (explicit billing errors only: 402, `insufficient_quota`, "credit balance is too low") →
 *    marked `out_of_credit`, no retry;
 *  - rate limit (429 RPM/RPD/TPM/TPD) → `AI_RATE_LIMITED` with the provider's wait; retried within the
 *    60-second window when the wait fits, never marks the connection (DEF-021);
 *  - request too large for the model's limit (413, "Request too large", context length) →
 *    `AI_REQUEST_TOO_LARGE`, not retried unchanged (DEF-020);
 *  - timeout, network or server error → up to 3 retries with jittered back-off, all within 60 seconds of the
 *    first attempt; then "busy";
 *  - after the first connection fails, the backup chat connection (if any) is tried once (with its retries);
 *  - a connection marked `out_of_credit` is skipped while another connection can answer; when none can, it
 *    gets one attempt, and a success sets it back to `active` (DEF-021 recovery);
 *  - a stream that stops after some text keeps the text and ends `incomplete` (no retry, the owner can retry).
 */
export type GatewayCode =
  | 'AI_KEY_INVALID'
  | 'AI_OUT_OF_CREDIT'
  | 'AI_RATE_LIMITED'
  | 'AI_REQUEST_TOO_LARGE'
  | 'AI_BUSY'
  | 'AI_REPLY_INCOMPLETE'
  | 'NO_AI_CONNECTION'
  /** RULE-139 (EC-259): the person of this request used the tokens of the month; nothing is sent to a provider. */
  | 'TOKEN_LIMIT_REACHED';

export type GatewayStatus = 'complete' | 'incomplete' | 'stopped' | 'failed';

export interface PreferredModel {
  connectionId: string;
  modelId: string;
}

export interface GatewayRequest {
  accountId: string;
  agentId: string | null;
  /** Metering label (ai_usage.job_kind), e.g. chat_reply, thread_summary. */
  jobKind: string;
  /** Agent model (FR-004) or light model (RULE-053); null → primary chat connection, default model. */
  preferred: PreferredModel | null;
  system: string;
  messages: ModelMessage[];
  maxOutputTokens?: number;
  /** Owner pressed Stop: the stream ends and keeps the text so far. */
  signal?: AbortSignal;
  /** Each piece of text as it arrives. */
  onDelta?: (text: string) => void | Promise<void>;
  /** Read-only tools the model may call (ADR-009 `web_search`); never tools that change state (RULE-069). */
  tools?: ToolSet;
  /**
   * RULE-131: let the AI provider search the web itself. A connection whose model has no such search gets `tools` instead,
   * and so does a refused search unless it says `otherwise: 'none'` (EC-235). The gateway writes the sources into it.
   */
  providerSearch?: ProviderSearch;
  /** Model steps when tools are given (tool calls + the final answer). Default 1. */
  maxSteps?: number;
}

/** The connection and model a request would use first (RULE-073 image check, tool support). */
export interface ResolvedModel {
  provider: AiProvider;
  modelId: string;
  /** From the provider's model list or documented model families (model-catalog); null when unknown. */
  supportsTools: boolean | null;
  /** Context window from the provider's model list; null when unknown. */
  contextWindow: number | null;
  /** RULE-131: the provider's own web search can be used with this model. */
  providerSearch: boolean;
}

export interface GatewayResult {
  status: GatewayStatus;
  text: string;
  code: GatewayCode | null;
  connectionId: string | null;
  modelId: string | null;
  usedBackup: boolean;
  /** Provider requests made (first attempts + retries, all connections). */
  attempts: number;
  tokensIn: number;
  tokensOut: number;
  /** AI_RATE_LIMITED: how long the provider asked to wait, in seconds; otherwise null. */
  retryAfterSeconds: number | null;
}

export interface GatewayLimits {
  maxRetries: number;
  retryWindowMs: number;
  baseDelayMs: number;
  /** No stream part for this long → timeout. */
  idleTimeoutMs: number;
}

export const DEFAULT_LIMITS: GatewayLimits = {
  maxRetries: 3,
  retryWindowMs: 60_000,
  baseDelayMs: 1_500,
  idleTimeoutMs: 30_000,
};

export interface GatewayDeps {
  db: Db;
  keyring: Keyring;
  clock: Clock;
  fetch: typeof fetch;
  upstreamOrigin?: string;
  modelFactory?: ModelFactory;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  limits?: Partial<GatewayLimits>;
  /** RULE-054: budget check after each metered call (UsageAlerts). Failures never affect the call. */
  afterUsage?: (accountId: string) => Promise<void>;
  /** US-004: owner alert when a connection becomes invalid or out of credit (NotificationService). */
  onConnectionProblem?: (
    accountId: string,
    connection: { id: string; provider: string },
    status: 'invalid' | 'out_of_credit',
  ) => Promise<void>;
}

type Failure = ProviderFailure;

interface AttemptOutcome {
  kind: 'complete' | 'partial' | 'stopped' | 'failed';
  text: string;
  failure?: Failure;
  retryAfterMs?: number;
  tokensIn?: number;
  tokensOut?: number;
  /** Cost the provider reported for this attempt, in USD micro-units (DEF-006; OpenRouter). */
  reportedCostMicros?: number;
}

/** Sum of provider-reported costs in step metadata, in USD micro-units; null when none was reported. */
export function reportedCostMicros(metadata: unknown): number | null {
  if (!metadata || typeof metadata !== 'object') return null;
  let total: number | null = null;
  for (const entry of Object.values(metadata as Record<string, unknown>)) {
    const usd = (entry as Record<string, unknown> | null)?.[REPORTED_COST_KEY];
    if (typeof usd === 'number' && Number.isFinite(usd) && usd >= 0) total = (total ?? 0) + usd * 1_000_000;
  }
  return total;
}

interface Candidate {
  connection: CallConnection;
  modelId: string | null;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Rough token estimate for metering partial replies and trimming context (≈ 3.5 characters per token). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3.5);
}

/** Maps a provider error to the RULE-052 failure class (DEF-020, DEF-021: provider-errors.ts). */
export function classifyError(error: unknown): { failure: Failure; retryAfterMs?: number } {
  if (APICallError.isInstance(error)) {
    return classifyProviderError({
      status: error.statusCode,
      body: error.responseBody,
      headers: error.responseHeaders,
    });
  }
  if (StreamProviderError.isInstance(error)) {
    // AI SDK 7 wraps a provider error object that arrives inside the stream; classify the original payload
    // (as AI SDK 6 passed it through), so billing / rate-limit codes in it are still read.
    return classifyProviderError({ status: undefined, body: error.data ?? { message: error.message } });
  }
  if (error instanceof Error) {
    // Network errors, timeouts, broken streams; a provider error object may arrive inside the stream.
    return classifyProviderError({ status: undefined, body: { message: error.message } });
  }
  if (typeof error === 'object' && error !== null) {
    // OpenAI-compatible streams pass the provider's `error` object through unchanged.
    return classifyProviderError({ status: undefined, body: error });
  }
  return { failure: 'retryable' };
}

export function codeFor(failure: Failure): GatewayCode {
  switch (failure) {
    case 'key_invalid':
      return 'AI_KEY_INVALID';
    case 'no_credit':
      return 'AI_OUT_OF_CREDIT';
    case 'rate_limited':
      return 'AI_RATE_LIMITED';
    case 'too_large':
      return 'AI_REQUEST_TOO_LARGE';
    default:
      return 'AI_BUSY';
  }
}

/** Failures worth another attempt on the same connection (within the RULE-052 window). */
function retryable(failure: Failure | undefined): boolean {
  return failure === 'retryable' || failure === 'rate_limited';
}

interface CachedModels {
  items?: ModelInfo[];
}

export class ModelGateway {
  private readonly limits: GatewayLimits;
  private readonly modelFactory: ModelFactory;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;

  constructor(private readonly deps: GatewayDeps) {
    this.limits = { ...DEFAULT_LIMITS, ...deps.limits };
    this.modelFactory = deps.modelFactory ?? createLanguageModel;
    this.sleep = deps.sleep ?? defaultSleep;
    this.random = deps.random ?? Math.random;
  }

  private http(): ModelHttp {
    return { fetch: this.deps.fetch, upstreamOrigin: this.deps.upstreamOrigin };
  }

  /** True when the account has at least one chat connection (API-041 409 NO_AI_CONNECTION otherwise). */
  async hasChatConnection(accountId: string): Promise<boolean> {
    const rows = await connectionsForCalls(this.deps.db, accountId);
    return rows.some((r) => r.purpose === 'chat');
  }

  /** Every provider a chat could use: the workspace asks for the notice of each before the first text (RULE-012). */
  async chatProviders(accountId: string): Promise<AiProvider[]> {
    const rows = await connectionsForCalls(this.deps.db, accountId);
    return [...new Set(rows.filter((r) => r.purpose === 'chat').map((r) => r.provider as AiProvider))];
  }

  /** Provider of the connection a request would use first (for the RULE-012 transfer-notice check). */
  async primaryProvider(accountId: string, preferred: PreferredModel | null): Promise<AiProvider | null> {
    const [first] = await this.candidates(accountId, preferred);
    return (first?.connection.provider as AiProvider | undefined) ?? null;
  }

  /** The owner's light model (RULE-053), or null when none is set or its connection is gone. */
  async lightModel(accountId: string): Promise<PreferredModel | null> {
    const [row] = await this.deps.db.query<{
      light_model_connection_id: string | null;
      light_model_id: string | null;
    }>(`select light_model_connection_id, light_model_id from public.owner_settings where account_id = $1`, [
      accountId,
    ]);
    return row?.light_model_connection_id && row.light_model_id
      ? { connectionId: row.light_model_connection_id, modelId: row.light_model_id }
      : null;
  }

  /**
   * The provider and model the first attempt of a request would use, or null when no usable chat connection
   * exists. Reads the cached model list (fetching it once if needed).
   */
  async resolveModel(accountId: string, preferred: PreferredModel | null): Promise<ResolvedModel | null> {
    const all = await this.candidates(accountId, preferred);
    // A connection parked as out of credit is used only when no active one can answer (stream() order).
    const ordered = [
      ...all.filter((c) => c.connection.status === 'active'),
      ...all.filter((c) => c.connection.status === 'out_of_credit'),
    ];
    for (const candidate of ordered) {
      const { connection } = candidate;
      let modelId = candidate.modelId;
      if (!modelId) {
        const apiKey = await keyForCall(this.deps.db, this.deps.keyring, connection);
        const model = await this.defaultModel(connection, apiKey);
        if (typeof model !== 'string') continue;
        modelId = model;
      }
      const info = await this.cachedModel(connection, modelId);
      const provider = connection.provider as AiProvider;
      return {
        provider,
        modelId,
        supportsTools: toolSupport(provider, { id: modelId, supportsTools: info?.supportsTools ?? null }),
        contextWindow: info?.contextWindow ?? null,
        providerSearch: supportsProviderSearch(provider, { id: modelId, webSearch: info?.webSearch }),
      };
    }
    return null;
  }

  /**
   * RULE-182: a model that reads pictures, or null when no usable connection has one. The light model first, then `preferred`, then the
   * best of the models that each connection lists.
   */
  async visionModel(accountId: string, preferred: PreferredModel | null): Promise<PreferredModel | null> {
    const wanted = [await this.lightModel(accountId), preferred].filter((m) => m !== null);
    const usable = (await this.candidates(accountId, preferred)).map((c) => c.connection);
    for (const { connectionId, modelId } of wanted) {
      const connection = usable.find((c) => c.id === connectionId && c.status === 'active');
      if (connection && canReadImages(connection.provider, modelId)) return { connectionId, modelId };
    }
    for (const connection of usable.filter((c) => c.status === 'active')) {
      const apiKey = await keyForCall(this.deps.db, this.deps.keyring, connection);
      await this.defaultModel(connection, apiKey); // reads the list of models when it is not known yet
      const { items = [] } = ((await cachedModels(this.deps.db, connection)) ?? {}) as CachedModels;
      const found = defaultModels(connection.provider as AiProvider, items).find((m) =>
        canReadImages(connection.provider, m.id),
      );
      if (found) return { connectionId: connection.id, modelId: found.id };
    }
    return null;
  }

  /** DEF-022: the context budget for the model a request would use first (NFR-012 default when unknown). */
  async contextBudget(accountId: string, preferred: PreferredModel | null): Promise<ContextBudget> {
    const model = await this.resolveModel(accountId, preferred).catch(() => null);
    return contextBudget(model);
  }

  private async cachedModel(conn: CallConnection, modelId: string): Promise<ModelInfo | undefined> {
    const cached = (await cachedModels(this.deps.db, conn)) as CachedModels | undefined;
    return cached?.items?.find((m) => m.id === modelId);
  }

  private async candidates(accountId: string, preferred: PreferredModel | null): Promise<Candidate[]> {
    const chat = (await connectionsForCalls(this.deps.db, accountId)).filter((c) => c.purpose === 'chat');
    const primary = chat.find((c) => c.role === 'primary');
    const backup = chat.find((c) => c.role === 'backup');
    const preferredConn = preferred ? chat.find((c) => c.id === preferred.connectionId) : undefined;
    const first: Candidate | undefined = preferredConn
      ? { connection: preferredConn, modelId: preferred?.modelId ?? null }
      : (primary ?? backup)
        ? { connection: (primary ?? backup) as CallConnection, modelId: null }
        : undefined;
    if (!first) return [];
    // The other chat connection is the fallback (normally the backup; the primary when the agent's model is
    // on the backup connection).
    const other = first.connection.role === 'primary' ? backup : primary;
    return other ? [first, { connection: other, modelId: null }] : [first];
  }

  /**
   * The connection's default model (DEF-019, replaces DEV-30's "first model listed"): a chat model that
   * supports tool calling, chosen by model-catalog.ts from the cached list (API-021).
   */
  private async defaultModel(conn: CallConnection, apiKey: string): Promise<string | { failure: Failure }> {
    const provider = conn.provider as AiProvider;
    const items = ((await cachedModels(this.deps.db, conn)) as CachedModels | undefined)?.items;
    if (items && chatModels(items).length > 0) {
      const picked = pickDefaultModel(provider, items);
      if (picked) return picked.id;
    }
    const result = await fetchModels(
      { provider: conn.provider as AiProvider, apiKey, baseUrl: conn.base_url },
      this.http(),
    );
    if (!result.ok) {
      const failure: Failure =
        result.errorCode === 'AI_KEY_REJECTED'
          ? 'key_invalid'
          : result.errorCode === 'AI_OUT_OF_CREDIT'
            ? 'no_credit'
            : 'retryable';
      return { failure };
    }
    await cacheModels(this.deps.db, conn, { items: result.models }, this.deps.clock.now());
    const id = pickDefaultModel(provider, result.models)?.id;
    return id ?? { failure: 'rejected' };
  }

  /** Streams one reply with the RULE-052 policy. Never throws for provider problems. */
  async stream(request: GatewayRequest): Promise<GatewayResult> {
    try {
      return await this.answer(request);
    } finally {
      const searches = request.providerSearch?.searches ?? 0;
      if (searches > 0)
        // API-210: for information only, so a failed count never fails the answer.
        await this.deps.db
          .query(`select app.count_provider_searches($1, $2)`, [this.deps.clock.now(), searches])
          .catch((error: Error) => logger.error({ event: 'ai.search_count_failed', errorType: error.name }));
    }
  }

  private async answer(request: GatewayRequest): Promise<GatewayResult> {
    const result: GatewayResult = {
      status: 'failed',
      text: '',
      code: 'NO_AI_CONNECTION',
      connectionId: null,
      modelId: null,
      usedBackup: false,
      attempts: 0,
      tokensIn: 0,
      tokensOut: 0,
      retryAfterSeconds: null,
    };
    // Before the call only: an answer that is already running is finished (RULE-139).
    if (await monthlyTokensUsedUp(this.deps.db, this.deps.clock.now()))
      return { ...result, code: 'TOKEN_LIMIT_REACHED' };
    const candidates = await this.candidates(request.accountId, request.preferred);
    // Codes per candidate, in candidate order: the first connection's problem is the one reported (TC-016).
    const codes = new Map<Candidate, { code: GatewayCode; retryAfterMs?: number }>();
    // EC-014: a connection marked invalid stops until the owner fixes it. DEF-021: a connection marked out of
    // credit is parked: tried last, once, so a wrong mark (or new credit) recovers on the next success.
    const active = candidates.filter((c) => c.connection.status === 'active');
    const parked = candidates.filter((c) => c.connection.status === 'out_of_credit');
    for (const c of candidates) {
      if (c.connection.status === 'invalid') codes.set(c, { code: 'AI_KEY_INVALID' });
      if (c.connection.status === 'out_of_credit') codes.set(c, { code: 'AI_OUT_OF_CREDIT' });
    }

    for (const candidate of [...active, ...parked]) {
      const { connection } = candidate;
      const probe = connection.status === 'out_of_credit';
      const apiKey = await keyForCall(this.deps.db, this.deps.keyring, connection);
      const model = candidate.modelId ?? (await this.defaultModel(connection, apiKey));
      if (typeof model !== 'string') {
        if (!probe) await this.markConnection(connection, model.failure);
        if (!probe || model.failure !== 'retryable') codes.set(candidate, { code: codeFor(model.failure) });
        continue;
      }
      result.connectionId = connection.id;
      result.modelId = model;
      result.usedBackup = candidate !== candidates[0];

      const outcome = await this.withRetries(
        request,
        connection,
        model,
        apiKey,
        result,
        probe ? 0 : undefined,
      );
      if (probe && (outcome.kind === 'complete' || outcome.kind === 'partial'))
        await this.recover(connection);
      if (outcome.kind === 'complete')
        return { ...result, status: 'complete', text: outcome.text, code: null };
      if (outcome.kind === 'stopped') return { ...result, status: 'stopped', text: outcome.text, code: null };
      if (outcome.kind === 'partial') {
        return { ...result, status: 'incomplete', text: outcome.text, code: 'AI_REPLY_INCOMPLETE' };
      }
      const failure = outcome.failure ?? 'retryable';
      if (!probe) await this.markConnection(connection, failure);
      codes.set(candidate, { code: codeFor(failure), retryAfterMs: outcome.retryAfterMs });
      if (request.signal?.aborted) return { ...result, status: 'stopped', text: '', code: null };
    }
    const first = candidates.map((c) => codes.get(c)).find((c) => c !== undefined);
    const code = first?.code ?? 'NO_AI_CONNECTION';
    const retryAfterSeconds =
      code === 'AI_RATE_LIMITED' && first?.retryAfterMs ? Math.ceil(first.retryAfterMs / 1000) : null;
    return { ...result, status: 'failed', text: '', code, retryAfterSeconds };
  }

  /** DEF-021: a parked (out of credit) connection that answered is active again. */
  private async recover(connection: CallConnection): Promise<void> {
    await setCallStatus(this.deps.db, connection, 'active');
    logger.info({ event: 'ai.connection_recovered', connectionId: connection.id });
  }

  private async markConnection(connection: CallConnection, failure: Failure): Promise<void> {
    const status = failure === 'key_invalid' ? 'invalid' : failure === 'no_credit' ? 'out_of_credit' : null;
    if (!status) return;
    await setCallStatus(this.deps.db, connection, status);
    logger.warn({ event: 'ai.connection_disabled', connectionId: connection.id, status });
    if (connection.status !== status) {
      await this.deps
        .onConnectionProblem?.(
          connection.account_id,
          { id: connection.id, provider: connection.provider },
          status,
        )
        .catch(() => logger.warn({ event: 'ai.connection_alert_failed', connectionId: connection.id }));
    }
  }

  private async withRetries(
    request: GatewayRequest,
    connection: CallConnection,
    modelId: string,
    apiKey: string,
    result: GatewayResult,
    maxRetries = this.limits.maxRetries,
  ): Promise<AttemptOutcome> {
    const started = this.deps.clock.now().getTime();
    let outcome: AttemptOutcome = { kind: 'failed', text: '', failure: 'retryable' };
    const info = await this.cachedModel(connection, modelId);
    let search =
      request.providerSearch &&
      supportsProviderSearch(connection.provider as AiProvider, { id: modelId, webSearch: info?.webSearch })
        ? request.providerSearch
        : null;
    const run = async () => {
      result.attempts += 1;
      const done = await this.attempt(request, connection, modelId, apiKey, info, search);
      await this.meter(request, connection, modelId, done);
      result.tokensIn += done.tokensIn ?? 0;
      result.tokensOut += done.tokensOut ?? 0;
      return done;
    };
    for (let retry = 0; retry <= maxRetries; retry++) {
      if (retry > 0) {
        const backoff = this.limits.baseDelayMs * 2 ** (retry - 1) * (0.5 + this.random() * 0.5);
        const delay = Math.max(backoff, outcome.retryAfterMs ?? 0);
        const elapsed = this.deps.clock.now().getTime() - started;
        if (elapsed + delay >= this.limits.retryWindowMs) break; // RULE-052: all retries within 60 s
        await this.sleep(delay);
        if (request.signal?.aborted) return { kind: 'stopped', text: '' };
      }
      outcome = await run();
      if (search && (outcome.failure === 'rejected' || outcome.failure === 'key_invalid')) {
        // EC-235: the search tool was refused, or (OpenAI) the key may not use the API that has it. The same question goes
        // again without it; a key that is really wrong fails again.
        search.refused = true;
        search = null;
        outcome = await run();
      }
      // DEF-020: a request too large for the model's limit is never resent unchanged.
      if (outcome.kind !== 'failed' || !retryable(outcome.failure)) return outcome;
    }
    return outcome;
  }

  private toolsFor(request: GatewayRequest, provider: AiProvider, search: ProviderSearch | null) {
    if (search) return search.left > 0 ? providerSearchTool(provider, search.left) : {};
    const refused = request.providerSearch?.refused && request.providerSearch.otherwise === 'none';
    if (!request.tools || refused) return {};
    return { tools: request.tools, stopWhen: isStepCount(request.maxSteps ?? 1) };
  }

  private async attempt(
    request: GatewayRequest,
    connection: CallConnection,
    modelId: string,
    apiKey: string,
    info: ModelInfo | undefined,
    search: ProviderSearch | null,
  ): Promise<AttemptOutcome> {
    const controller = new AbortController();
    let reason: 'stop' | 'idle' | null = null;
    const onStop = () => {
      reason ??= 'stop';
      controller.abort();
    };
    if (request.signal?.aborted) return { kind: 'stopped', text: '' };
    request.signal?.addEventListener('abort', onStop, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Nothing arrives while the provider searches the web.
    const idleMs = this.limits.idleTimeoutMs * (search ? 2 : 1);
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        reason ??= 'idle';
        controller.abort();
      }, idleMs);
    };

    let text = '';
    let error: unknown = null;
    let usage: { inputTokens?: number; outputTokens?: number } | null = null;
    let reported: number | null = null;
    let paused = false;
    /** Start of the piece of text that is being written; its citations arrive at its end. */
    let pieceStart = 0;
    const write = async (piece: string) => {
      text += piece;
      await request.onDelta?.(piece);
    };
    search?.restart();
    // DEF-022: the reply length asked for stays within the model's budget (free-tier per-minute limits count it).
    const cap = contextBudget({
      provider: connection.provider as AiProvider,
      contextWindow: info?.contextWindow ?? null,
    }).maxOutputTokens;
    try {
      const model = this.modelFactory(
        {
          provider: connection.provider as AiProvider,
          apiKey,
          baseUrl: connection.base_url,
          modelId,
          ...(search ? { providerSearch: true } : {}),
        },
        this.http(),
      );
      arm();
      const stream = streamText({
        model,
        instructions: request.system,
        messages: request.messages,
        maxOutputTokens: Math.min(request.maxOutputTokens ?? cap, cap),
        ...this.toolsFor(request, connection.provider as AiProvider, search),
        maxRetries: 0, // the RULE-052 policy above owns retries
        abortSignal: controller.signal,
        onError: () => undefined, // handled from the stream parts below
      });
      for await (const part of stream.stream) {
        arm();
        if (part.type === 'text-delta') {
          await write(part.text);
        } else if (part.type === 'text-start') {
          pieceStart = text.length;
        } else if (part.type === 'text-end') {
          if (search && part.citations?.length)
            await write(search.cite(text.slice(pieceStart), part.citations));
        } else if (part.type === 'source') {
          search?.found(part);
        } else if (part.type === 'tool-call') {
          if (part.providerExecuted) search?.called();
        } else if (part.type === 'tool-result') {
          if (part.providerExecuted) search?.answered(part.output);
        } else if (part.type === 'error') {
          error = part.error;
          break;
        } else if (part.type === 'abort') {
          break;
        } else if (part.type === 'finish-step') {
          const cost = reportedCostMicros(part.providerMetadata);
          if (cost !== null) reported = (reported ?? 0) + cost;
          paused = part.rawFinishReason === 'pause_turn'; // Anthropic stopped a long search before the answer was done
        } else if (part.type === 'finish') {
          usage = part.totalUsage;
        }
      }
    } catch (caught) {
      error = caught;
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onStop);
    }

    const tokensIn = usage?.inputTokens ?? (text ? estimateTokens(request.system) : 0);
    const tokensOut = usage?.outputTokens ?? estimateTokens(text);
    const metered = { tokensIn, tokensOut, ...(reported === null ? {} : { reportedCostMicros: reported }) };
    if (reason === 'stop') return { kind: 'stopped', text, ...metered };
    if (!error && reason === null && usage && !paused) return { kind: 'complete', text, ...metered };
    if (text.length > 0) return { kind: 'partial', text, ...metered }; // EC-017
    const classified = error ? classifyError(error) : { failure: 'retryable' as const };
    // What the provider answered, by code only: its text can repeat the question (RULE-125).
    logger.warn({
      event: 'ai.attempt_failed',
      provider: connection.provider,
      modelId,
      failure: classified.failure,
      httpStatus: APICallError.isInstance(error) ? error.statusCode : undefined,
      errorType: error instanceof Error ? error.name : undefined,
      idle: reason === 'idle' || undefined,
    });
    return { kind: 'failed', text: '', ...classified, tokensIn: 0, tokensOut: 0 };
  }

  /**
   * ai_usage row per provider response that produced tokens. Cost order (DEF-006): the owner's price table
   * (a connection-specific price, then one for every connection) wins; without a price, the cost the provider
   * reported (OpenRouter); otherwise 0.
   */
  private async meter(
    request: GatewayRequest,
    connection: CallConnection,
    modelId: string,
    outcome: AttemptOutcome,
  ): Promise<void> {
    const tokensIn = outcome.tokensIn ?? 0;
    const tokensOut = outcome.tokensOut ?? 0;
    if (tokensIn === 0 && tokensOut === 0) return;
    const [price] = await this.deps.db.query<{ i: string | number; o: string | number }>(
      `select input_micros_per_mtok as i, output_micros_per_mtok as o from ops.model_price
       where account_id = $1 and model_id = $3 and (connection_id = $2 or connection_id is null)
       order by connection_id nulls last limit 1`,
      [request.accountId, ownConnectionId(connection), modelId],
    );
    const cost = price
      ? Math.round((tokensIn * Number(price.i) + tokensOut * Number(price.o)) / 1_000_000)
      : Math.round(outcome.reportedCostMicros ?? 0);
    await insertUsage(this.deps.db, {
      accountId: request.accountId,
      agentId: request.agentId,
      connectionId: ownConnectionId(connection),
      jobKind: request.jobKind,
      modelId,
      tokensIn,
      tokensOut,
      audioSeconds: 0,
      costMicros: cost,
      now: this.deps.clock.now(),
    });
    await this.deps
      .afterUsage?.(request.accountId)
      .catch(() => logger.warn({ event: 'ai.budget_check_failed' }));
  }
}
