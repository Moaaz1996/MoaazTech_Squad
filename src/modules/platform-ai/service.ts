import { randomUUID } from 'node:crypto';

import { APICallError, streamText, type LanguageModel, type ModelMessage } from 'ai';

import { open, seal, type Keyring } from '@/lib/crypto/envelope';
import type { StaffDb } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import {
  classifyError,
  codeFor,
  defaultModels,
  estimateTokens,
  fetchModels,
  keyTestError,
  lastFour,
  platformKeyFor as sealedFor,
  reportedCostMicros,
  testApiKey,
  type ConnectionTestResult,
  type GatewayCode,
  type ModelFactory,
} from '@/modules/ai';
import type { AiProvider } from '@/modules/privacy';

import * as repo from './repo';
import type { PlatformAiRole, PlatformAiSave } from './schemas';

export interface PlatformAiDeps {
  /** Undefined while the staff connection is not configured: the page answers 503. */
  db: StaffDb | undefined;
  keyring: Keyring;
  fetch: typeof fetch;
  modelFactory: ModelFactory;
  /** Test-only fake upstream (e2e). Undefined in every deployment. */
  upstreamOrigin?: string;
}

/** API `PlatformAiConnection`: never the key (RULE-050). */
export interface PlatformAiConnection {
  role: PlatformAiRole;
  provider: AiProvider;
  label: string;
  keyLast4: string;
  status: 'active' | 'invalid' | 'out_of_credit';
  baseUrl: string | null;
  testedAt: string;
}

export interface PlatformAnswer {
  text: string;
  modelId: string;
  tokensIn: number;
  tokensOut: number;
  costMicros: number;
  /** False: cut off by the provider or the length limit. */
  complete: boolean;
}

const ROLES: PlatformAiRole[] = ['primary', 'backup'];
/** ADR-043 §4 (P): one call to the provider. */
const ANSWER_MS = 60_000;
const ANSWER_MAX_TOKENS = 4_096;
/** DEF-039, DEF-040: a listed model can be refused for this key, or be overloaded; so many are tried. */
const MODELS_TRIED = 3;
/** A model that has sent nothing for so long gives way to the next one. */
const FIRST_PART_MS = 25_000;

/** `AI_REFUSED`: the provider answered, but not with this model or this request. */
type AskCode = GatewayCode | 'AI_REFUSED';
interface AskFailure {
  failed: AskCode;
  /** For the staff: which model failed and the HTTP status or a fixed word; never text of the provider. */
  tried: string[];
}
/** These say something about one model; the others about the key or the request. */
const NEXT_MODEL: AskCode[] = ['AI_REFUSED', 'AI_BUSY', 'AI_RATE_LIMITED'];

/**
 * CR-022 (US-139, FR-157; RULE-142; ADR-043 §3): the platform's own AI connections, for agent tests and the platform
 * workspace. Never for a customer (RULE-113): it works on the staff connection only. Outside it only the open workspace
 * reaches the connections (`app.workspace_ai_connections`, ADR-045 §4). The caller has checked the platform owner and the fresh re-authentication; the database checks the owner again.
 */
export class PlatformAiService {
  constructor(private readonly deps: PlatformAiDeps) {}

  private get db(): StaffDb {
    const { db } = this.deps;
    if (!db) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'STAFF_DATABASE_URL is not configured.' });
    return db;
  }

  private http() {
    return { fetch: this.deps.fetch, upstreamOrigin: this.deps.upstreamOrigin };
  }

  /** API-234, the main connection first. */
  async list(staffId: string): Promise<PlatformAiConnection[]> {
    return (await repo.list(this.db, staffId)).map((row) => ({
      role: row.role,
      provider: row.provider,
      label: row.label,
      keyLast4: row.key_last4,
      status: row.status,
      baseUrl: row.base_url,
      testedAt: new Date(row.tested_at).toISOString(),
    }));
  }

  /** API-235: a key that does not pass the test is not saved, and the old one stays (RULE-051). */
  async save(
    call: { staffId: string; requestId: string },
    role: PlatformAiRole,
    { provider, label = '', apiKey, baseUrl }: PlatformAiSave,
  ): Promise<PlatformAiConnection> {
    const { db } = this;
    const result = await testApiKey({ provider, apiKey, baseUrl }, this.http());
    if (!result.ok) throw keyTestError(result);
    const id = randomUUID();
    await repo.save(db, {
      ...call,
      id,
      role,
      provider,
      label,
      keyLast4: lastFour(apiKey),
      baseUrl: baseUrl ?? null,
      sealed: seal(this.deps.keyring, apiKey, sealedFor(id)),
    });
    const saved = (await this.list(call.staffId)).find((c) => c.role === role);
    if (!saved) throw new AppError('CONFLICT'); // removed again at the same moment
    return saved;
  }

  /** API-236. */
  async remove(call: { staffId: string; requestId: string }, role: PlatformAiRole): Promise<void> {
    if (!(await repo.remove(this.db, call.staffId, role, call.requestId))) throw new AppError('NOT_FOUND');
  }

  /** API-237. A busy provider or a timeout says nothing about the key, so the state stays. */
  async test(staffId: string, role: PlatformAiRole): Promise<ConnectionTestResult> {
    const { db } = this;
    const found = await repo.secret(db, staffId, role);
    if (!found) throw new AppError('NOT_FOUND');
    const { id, provider, baseUrl, sealed } = found;
    const apiKey = open(this.deps.keyring, sealed, sealedFor(id)).toString('utf8');
    const result = await testApiKey({ provider, apiKey, baseUrl }, this.http());
    if (result.ok) await repo.setStatus(db, staffId, id, 'active');
    else if (result.errorCode === 'AI_KEY_REJECTED') await repo.setStatus(db, staffId, id, 'invalid');
    else if (result.errorCode === 'AI_OUT_OF_CREDIT') await repo.setStatus(db, staffId, id, 'out_of_credit');
    return result.ok
      ? { ok: true, errorCode: null, providerMessage: null }
      : { ok: false, errorCode: result.errorCode, providerMessage: result.providerMessage };
  }

  /** EC-267: a test without any connection of the platform; no key of a customer is ever tried (RULE-142). */
  async assertConnected(staffId: string): Promise<void> {
    for (const role of ROLES) if (await repo.secret(this.db, staffId, role)) return;
    throw new AppError('NO_AI_CONNECTION', { rule: 'RULE-142' });
  }

  /**
   * One answer without tools, on the main connection and then on the backup. The error of the main one is reported. The text
   * is given back only: nothing here logs or stores it (RULE-143).
   */
  async answer(
    staffId: string,
    call: { system: string; messages: ModelMessage[]; modelId?: string },
  ): Promise<PlatformAnswer> {
    let first: AskFailure | undefined;
    for (const role of ROLES) {
      const found = await repo.secret(this.db, staffId, role);
      if (!found) continue;
      const answer = await this.ask(found, call);
      if (!('failed' in answer)) {
        await repo.setStatus(this.db, staffId, found.id, 'active');
        return answer;
      }
      const { failed } = answer;
      if (failed === 'AI_KEY_INVALID') await repo.setStatus(this.db, staffId, found.id, 'invalid');
      if (failed === 'AI_OUT_OF_CREDIT') await repo.setStatus(this.db, staffId, found.id, 'out_of_credit');
      first ??= answer;
    }
    if (!first) throw new AppError('NO_AI_CONNECTION', { rule: 'RULE-142' });
    const { failed, tried } = first;
    if (failed === 'AI_KEY_INVALID') throw new AppError('AI_KEY_REJECTED');
    if (failed === 'AI_OUT_OF_CREDIT' || failed === 'AI_RATE_LIMITED') throw new AppError(failed);
    throw new AppError('SERVICE_UNAVAILABLE', {
      localizedDetail: tried.length
        ? {
            key: failed === 'AI_REFUSED' ? 'aiModelsRefused' : 'aiModelsBusy',
            params: { tried: tried.join(', ') },
          }
        : { key: 'aiNoAnswer' },
    });
  }

  private async ask(
    { id, provider, baseUrl, sealed }: NonNullable<Awaited<ReturnType<typeof repo.secret>>>,
    { system, messages, modelId: asked }: { system: string; messages: ModelMessage[]; modelId?: string },
  ): Promise<PlatformAnswer | AskFailure> {
    const apiKey = open(this.deps.keyring, sealed, sealedFor(id)).toString('utf8');
    let modelIds = asked ? [asked] : [];
    if (!asked) {
      const list = await fetchModels({ provider, apiKey, baseUrl }, this.http());
      if (!list.ok) {
        const { errorCode } = list;
        logger.warn({ event: 'platform_ai.no_models', provider, reason: errorCode });
        if (errorCode === 'AI_KEY_REJECTED') return { failed: 'AI_KEY_INVALID', tried: [] };
        return { failed: errorCode === 'AI_TIMEOUT' ? 'AI_BUSY' : errorCode, tried: [] };
      }
      modelIds = defaultModels(provider, list.models)
        .slice(0, MODELS_TRIED)
        .map((m) => m.id);
    }
    const deadline = AbortSignal.timeout(ANSWER_MS); // for all models together
    const tried: string[] = [];
    const codes = new Set<AskCode>();
    for (const modelId of modelIds) {
      const model = this.deps.modelFactory({ provider, apiKey, baseUrl, modelId }, this.http());
      const answer = await this.askModel(model, { system, messages, deadline });
      if (!('failed' in answer)) return { ...answer, modelId };
      const { reason } = answer;
      logger.warn({ event: 'platform_ai.no_answer', provider, modelId, reason });
      tried.push(`${modelId}: ${reason}`);
      codes.add(answer.failed);
      if (!NEXT_MODEL.includes(answer.failed)) return { failed: answer.failed, tried };
      if (deadline.aborted) break;
    }
    // Different reasons per model: busy, since one of them may answer later.
    const [only] = codes;
    return { failed: codes.size === 1 && only ? only : 'AI_BUSY', tried };
  }

  private async askModel(
    model: LanguageModel,
    call: { system: string; messages: ModelMessage[]; deadline: AbortSignal },
  ): Promise<Omit<PlatformAnswer, 'modelId'> | { failed: AskCode; reason: string }> {
    const { system, messages, deadline } = call;
    const silent = new AbortController();
    const timer = setTimeout(() => silent.abort(), FIRST_PART_MS);
    const failure = (error: unknown): { failed: AskCode; reason: string } => {
      const { failure } = classifyError(error);
      const status = APICallError.isInstance(error) ? error.statusCode : undefined;
      return {
        failed: failure === 'rejected' ? 'AI_REFUSED' : codeFor(failure),
        reason: String(status ?? 'connection error'),
      };
    };
    let text = '';
    let costMicros = 0;
    let finish = 'stop';
    let usage: { inputTokens?: number; outputTokens?: number } = {};
    try {
      const stream = streamText({
        model,
        instructions: system,
        messages,
        maxOutputTokens: ANSWER_MAX_TOKENS,
        maxRetries: 0,
        abortSignal: AbortSignal.any([deadline, silent.signal]),
        onError: () => undefined, // handled from the parts below
      });
      for await (const part of stream.stream) {
        if (part.type === 'text-delta' || part.type === 'reasoning-delta') clearTimeout(timer);
        if (part.type === 'text-delta') text += part.text;
        else if (part.type === 'error') return failure(part.error);
        else if (part.type === 'abort') return { failed: 'AI_BUSY', reason: 'timeout' };
        else if (part.type === 'finish-step') costMicros += reportedCostMicros(part.providerMetadata) ?? 0;
        else if (part.type === 'finish') {
          usage = part.totalUsage;
          finish = part.finishReason;
        }
      }
    } catch (error) {
      return failure(error);
    } finally {
      clearTimeout(timer);
    }
    if (!text.trim()) return { failed: 'AI_BUSY', reason: `empty answer (${finish})` };
    return {
      text,
      tokensIn: usage.inputTokens ?? estimateTokens(system),
      tokensOut: usage.outputTokens ?? estimateTokens(text),
      costMicros: Math.round(costMicros),
      complete: finish === 'stop',
    };
  }
}
