import { createHmac } from 'node:crypto';

import { after } from 'next/server';

import { createKeyring, type Keyring } from '@/lib/crypto/envelope';
import { getDb } from '@/lib/db/client';
import type { Db } from '@/lib/db/types';
import { e2eUpstreamOrigin, serverEnv, type ServerEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { R2ObjectStore, type ObjectStore } from '@/lib/storage/object-store';
import { systemClock, type Clock } from '@/lib/time/clock';
import { AgentService, MAX_INSTRUCTION_CHARS, charCount } from '@/modules/agents';
import { AiConnectionService, ModelGateway, type GatewayLimits, type ModelFactory } from '@/modules/ai';
import { AuthService, SupabaseAuthProvider, type AuthProvider } from '@/modules/auth';
import {
  ChatService,
  SupabaseBroadcastPublisher,
  TurnEngine,
  noopPublisher,
  type EngineOptions,
  type LivePublisher,
  type TurnScheduler,
} from '@/modules/chat';
import { DocumentService } from '@/modules/documents';
import { KbService } from '@/modules/kb';
import { TransferNoticeService, TrashService } from '@/modules/privacy';
import { RetrievalService } from '@/modules/retrieval';
import { SettingsService } from '@/modules/settings';
import { TrainingService } from '@/modules/training';
import { WebSearch, searchProvidersFromEnv, type SearchProvider } from '@/modules/web';

/**
 * Composition root: wires modules to their adapters. Route handlers and pages get services from here;
 * tests replace the whole container with fakes (setContainerForTests).
 */
export interface Container {
  env: ServerEnv;
  db: Db;
  clock: Clock;
  auth: AuthService;
  settings: SettingsService;
  notices: TransferNoticeService;
  ai: AiConnectionService;
  agents: AgentService;
  gateway: ModelGateway;
  engine: TurnEngine;
  chat: ChatService;
  documents: DocumentService;
  kb: KbService;
  training: TrainingService;
  trash: TrashService;
  web: WebSearch;
  retrieval: RetrievalService;
}

export interface ContainerParts {
  env: ServerEnv;
  db: Db;
  clock: Clock;
  keyring: Keyring;
  authProvider: AuthProvider;
  fetch: typeof fetch;
  /** Tests: fake AI models, retry timing, live publisher, scheduler and engine timings. */
  modelFactory?: ModelFactory;
  sleep?: (ms: number) => Promise<void>;
  gatewayLimits?: Partial<GatewayLimits>;
  live?: LivePublisher;
  schedule?: TurnScheduler;
  engineOptions?: Partial<EngineOptions>;
  /** Tests: in-memory object storage (null = not configured); default R2 from the environment. */
  objectStore?: ObjectStore | null;
  /** Tests: fake search services and a shorter lookup time limit. */
  searchProviders?: SearchProvider[];
  webTimeoutMs?: number;
}

/** Runs the turn after the HTTP response is sent (ADR-007: chat turns start immediately with `after()`). */
const afterResponse: TurnScheduler = (task) => {
  after(async () => {
    try {
      await task();
    } catch (error) {
      logger.error({ event: 'chat.runner_failed', errorType: (error as Error).name });
    }
  });
};

/** Key for chat confirmation tokens, derived from the server key (never the key itself). */
function confirmKey(env: ServerEnv): Buffer {
  return createHmac('sha256', env.APP_KEK ?? 'msq-local-development-key')
    .update('msq-confirm-token-v1')
    .digest();
}

const DEV_HASH_SALT = 'msq-local-development-salt';

/** R2 from the environment (ADR-006); the e2e fake endpoint only when E2E fakes are enabled. */
function objectStoreFromEnv(env: ServerEnv, fetchImpl: typeof fetch): ObjectStore | null {
  if (!env.R2_ACCOUNT_ID || !env.R2_ACCESS_KEY_ID || !env.R2_SECRET_ACCESS_KEY || !env.R2_BUCKET) return null;
  return new R2ObjectStore({
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_BUCKET,
    endpointOverride: e2eUpstreamOrigin(env),
    fetch: fetchImpl,
  });
}

/** RULE-048: an accepted instruction correction is added to the agent's current instructions. */
function correctedInstructions(current: string, correction: string): string {
  return `${current.trimEnd()}\n\nCorrection from the owner:\n${correction.trim()}`;
}

export function buildContainer(parts: ContainerParts): Container {
  const { env, db, clock, keyring } = parts;
  const auth = new AuthService({
    db,
    clock,
    keyring,
    provider: parts.authProvider,
    hashSalt: env.IP_HASH_SALT ?? DEV_HASH_SALT, // required on deployments (env.ts DEPLOYMENT_REQUIRED)
    idleMinutes: env.SESSION_IDLE_MINUTES,
  });
  const notices = new TransferNoticeService({ db, clock, currentNoticeVersion: env.TRANSFER_NOTICE_VERSION });
  const upstreamOrigin = e2eUpstreamOrigin(env);
  const agents = new AgentService({
    db,
    clock,
    activity: (tx, accountId, event, meta, metadata) => auth.activity(tx, accountId, event, meta, metadata),
  });
  const gateway = new ModelGateway({
    db,
    keyring,
    clock,
    fetch: parts.fetch,
    upstreamOrigin,
    modelFactory: parts.modelFactory,
    sleep: parts.sleep,
    limits: parts.gatewayLimits,
  });
  const live =
    parts.live ??
    (env.NEXT_PUBLIC_SUPABASE_URL && env.SUPABASE_SECRET_KEY
      ? new SupabaseBroadcastPublisher({
          url: env.NEXT_PUBLIC_SUPABASE_URL,
          secretKey: env.SUPABASE_SECRET_KEY,
          fetch: parts.fetch,
        })
      : noopPublisher);
  const schedule = parts.schedule ?? afterResponse;
  const web = new WebSearch({
    db,
    clock,
    providers: parts.searchProviders ?? searchProvidersFromEnv(env, { fetch: parts.fetch, upstreamOrigin }),
    timeoutMs: parts.webTimeoutMs,
  });
  const retrieval = new RetrievalService({ db, clock, gateway, web });
  const engine = new TurnEngine({
    db,
    gateway,
    agents,
    live,
    augmenter: retrieval,
    options: parts.engineOptions,
  });
  const documents = new DocumentService({
    db,
    clock,
    store: parts.objectStore === undefined ? objectStoreFromEnv(env, parts.fetch) : parts.objectStore,
    gateway,
    notices,
    schedule,
  });
  const kb = new KbService({
    db,
    clock,
    gateway,
    schedule,
    documentSections: (accountId, id) => documents.sections(accountId, id),
    previewInstructions: async (accountId, agentId, correction) => {
      const text = correctedInstructions(await agents.currentInstructions(accountId, agentId), correction);
      if (charCount(text) > MAX_INSTRUCTION_CHARS) throw new AppError('INSTRUCTIONS_TOO_LONG');
    },
    appendInstructions: async (accountId, agentId, correction) => {
      const text = correctedInstructions(await agents.currentInstructions(accountId, agentId), correction);
      await agents.saveInstructions(accountId, agentId, text);
    },
  });
  const chat = new ChatService({
    db,
    clock,
    gateway,
    notices,
    confirmKey: confirmKey(env),
    realtimeJwtSecret: env.SUPABASE_JWT_SECRET,
    schedule,
    runThread: (accountId, threadId) => engine.runThread(accountId, threadId),
  });
  const trash = new TrashService({
    db,
    clock,
    purge: [(a) => chat.purgeTrash(a), (a) => kb.purgeExpired(a), (a) => documents.purgeExpired(a)],
    restore: { kb_item: (a, id) => kb.restore(a, id), document: (a, id) => documents.restore(a, id) },
  });
  return {
    env,
    db,
    clock,
    auth,
    notices,
    settings: new SettingsService({ db }),
    agents,
    gateway,
    engine,
    chat,
    documents,
    kb,
    training: new TrainingService({ db, kb }),
    trash,
    web,
    retrieval,
    ai: new AiConnectionService({
      db,
      clock,
      keyring,
      auth,
      notices,
      fetch: parts.fetch,
      upstreamOrigin,
    }),
  };
}

function fromEnvironment(): Container {
  const env = serverEnv();
  if (!env.APP_KEK || !env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SECRET_KEY) {
    throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Server is not configured.' });
  }
  return buildContainer({
    env,
    db: getDb(),
    clock: systemClock,
    keyring: createKeyring(env.APP_KEK, env.APP_KEK_VERSION ?? 1),
    authProvider: new SupabaseAuthProvider({
      url: env.NEXT_PUBLIC_SUPABASE_URL,
      secretKey: env.SUPABASE_SECRET_KEY,
    }),
    fetch,
  });
}

let cached: Container | undefined;
let override: Container | undefined;

export function container(): Container {
  if (override) return override;
  cached ??= fromEnvironment();
  return cached;
}

/** Tests only. */
export function setContainerForTests(c: Container | undefined): void {
  override = c;
}
