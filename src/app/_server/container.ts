import { createKeyring, type Keyring } from '@/lib/crypto/envelope';
import { getDb } from '@/lib/db/client';
import type { Db } from '@/lib/db/types';
import { e2eUpstreamOrigin, serverEnv, type ServerEnv } from '@/lib/env';
import { AppError } from '@/lib/errors';
import { systemClock, type Clock } from '@/lib/time/clock';
import { AgentService } from '@/modules/agents';
import { AiConnectionService } from '@/modules/ai';
import { AuthService, SupabaseAuthProvider, type AuthProvider } from '@/modules/auth';
import { TransferNoticeService } from '@/modules/privacy';
import { SettingsService } from '@/modules/settings';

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
}

export interface ContainerParts {
  env: ServerEnv;
  db: Db;
  clock: Clock;
  keyring: Keyring;
  authProvider: AuthProvider;
  fetch: typeof fetch;
}

const DEV_HASH_SALT = 'msq-local-development-salt';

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
  return {
    env,
    db,
    clock,
    auth,
    notices,
    settings: new SettingsService({ db }),
    agents: new AgentService({
      db,
      clock,
      activity: (tx, accountId, event, meta, metadata) => auth.activity(tx, accountId, event, meta, metadata),
    }),
    ai: new AiConnectionService({
      db,
      clock,
      keyring,
      auth,
      notices,
      fetch: parts.fetch,
      upstreamOrigin: e2eUpstreamOrigin(env),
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
