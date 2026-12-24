import { openBlob, sealToBlob, type Keyring } from '@/lib/crypto/envelope';
import { randomToken, sha256Hex } from '@/lib/crypto/hash';
import { deleteSecret, revealSecret, storeSecret } from '@/lib/crypto/secrets';
import { sqlState, type Db } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import type { Clock } from '@/lib/time/clock';
import type { AuthService, RequestMeta, SessionUser } from '@/modules/auth';
import { PROVIDER_INFO, type AiProvider, type TransferNoticeService } from '@/modules/privacy';

import { chatModels, toolSupport } from './model-catalog';
import { fetchModels, type ModelInfo } from './models';
import * as openrouter from './openrouter';
import { testApiKey, type TestErrorCode } from './provider-test';
import * as repo from './repo';
import type { CreateConnectionInput } from './schemas';

/** API AiConnection (keys masked: RULE-050). */
export interface AiConnection {
  id: string;
  purpose: repo.Purpose;
  role: repo.Role;
  provider: AiProvider;
  label: string;
  keyLast4: string;
  status: repo.ConnectionStatus;
  baseUrl: string | null;
  testedAt: string | null;
  createdAt: string;
  policyUrl: string | null;
}

export interface ConnectionTestResult {
  ok: boolean;
  errorCode: TestErrorCode | null;
  providerMessage: string | null;
}

/** API-021: model lists are cached for 1 hour per connection. */
export const MODEL_CACHE_TTL_MS = 60 * 60 * 1000;

export interface AiDeps {
  db: Db;
  keyring: Keyring;
  clock: Clock;
  auth: AuthService;
  notices: TransferNoticeService;
  fetch: typeof fetch;
  /** Test-only fake upstream (e2e). Undefined in every deployment. */
  upstreamOrigin?: string;
}

export function toApi(row: repo.ConnectionRow): AiConnection {
  const provider = row.provider as AiProvider;
  return {
    id: row.id,
    purpose: row.purpose,
    role: row.role,
    provider,
    label: row.label ?? '',
    keyLast4: row.key_last4,
    status: row.status,
    baseUrl: row.base_url,
    testedAt: row.tested_at ? new Date(row.tested_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
    policyUrl: PROVIDER_INFO[provider]?.policyUrl ?? null,
  };
}

/** RULE-050: only the last 4 characters are ever shown. */
export function lastFour(key: string): string {
  return key.trim().slice(-4);
}

/** Maps a failed key test to the API-015/017 error (RULE-051: nothing is saved). */
export function keyTestError(result: { errorCode: TestErrorCode; providerMessage: string | null }): AppError {
  const detail = result.providerMessage ?? undefined;
  switch (result.errorCode) {
    case 'AI_KEY_REJECTED':
      return new AppError('AI_KEY_REJECTED', { detail });
    case 'AI_OUT_OF_CREDIT':
      return new AppError('AI_OUT_OF_CREDIT', { detail });
    case 'AI_RATE_LIMITED':
      return new AppError('AI_RATE_LIMITED', { detail, rule: 'RULE-051' });
    case 'AI_TIMEOUT':
      return new AppError('SERVICE_UNAVAILABLE', { detail: 'The provider did not answer the key test.' });
  }
}

export class AiConnectionService {
  constructor(private readonly deps: AiDeps) {}

  private http() {
    return { fetch: this.deps.fetch, upstreamOrigin: this.deps.upstreamOrigin };
  }

  async list(accountId: string): Promise<AiConnection[]> {
    return (await repo.listConnections(this.deps.db, accountId)).map(toApi);
  }

  private async assertSlotFree(accountId: string, purpose: repo.Purpose, role: repo.Role): Promise<void> {
    if (await repo.findByPurposeRole(this.deps.db, accountId, purpose, role)) {
      throw new AppError('CONFLICT', { detail: 'A connection with this purpose and role already exists.' });
    }
  }

  /** Encrypts the key and saves the connection after a successful test (RULE-050, RULE-051). */
  private async save(
    user: SessionUser,
    meta: RequestMeta,
    args: {
      purpose: repo.Purpose;
      role: repo.Role;
      provider: AiProvider;
      label: string | null;
      apiKey: string;
      baseUrl: string | null;
    },
  ): Promise<AiConnection> {
    const { db, keyring, clock, auth } = this.deps;
    try {
      return await db.transaction(async (tx) => {
        const secretId = await storeSecret(tx, keyring, user.accountId, args.apiKey);
        const row = await repo.insertConnection(tx, {
          accountId: user.accountId,
          purpose: args.purpose,
          role: args.role,
          provider: args.provider,
          label: args.label,
          keyLast4: lastFour(args.apiKey),
          secretId,
          baseUrl: args.baseUrl,
          testedAt: clock.now(),
        });
        await auth.activity(tx, user.accountId, 'key_added', meta, {
          provider: args.provider,
          purpose: args.purpose,
          role: args.role,
        });
        return toApi(row);
      });
    } catch (error) {
      // Lost a race for the same purpose/role (deferred unique constraint fails at commit).
      if (error instanceof AppError) throw error;
      if (sqlState(error) === '23505') throw new AppError('CONFLICT');
      throw error;
    }
  }

  // --- API-015 ------------------------------------------------------------------------------------------

  async create(user: SessionUser, input: CreateConnectionInput, meta: RequestMeta): Promise<AiConnection> {
    await this.deps.notices.assertAcknowledged(user.accountId, input.provider); // RULE-012
    await this.assertSlotFree(user.accountId, input.purpose, input.role);
    const apiKey = input.apiKey.trim();
    const result = await testApiKey(
      { provider: input.provider, apiKey, baseUrl: input.baseUrl },
      this.http(),
    );
    if (!result.ok) throw keyTestError(result);
    return this.save(user, meta, {
      purpose: input.purpose,
      role: input.role,
      provider: input.provider,
      label: input.label?.trim() || null,
      apiKey,
      baseUrl: input.baseUrl ?? null,
    });
  }

  // --- API-018 ------------------------------------------------------------------------------------------

  /** Changing the role swaps with the other connection of the same purpose, if any (US-004 backup). */
  async update(
    user: SessionUser,
    id: string,
    input: { label?: string; role?: repo.Role },
  ): Promise<AiConnection> {
    const { db } = this.deps;
    return db.transaction(async (tx) => {
      const current = await repo.findConnection(tx, user.accountId, id);
      if (!current) throw new AppError('NOT_FOUND');
      if (input.role && input.role !== current.role) {
        const other = await repo.findByPurposeRole(tx, user.accountId, current.purpose, input.role);
        if (other) await repo.updateConnection(tx, user.accountId, other.id, { role: current.role });
      }
      await repo.updateConnection(tx, user.accountId, id, {
        label: input.label === undefined ? undefined : input.label.trim() || null,
        role: input.role,
      });
      const updated = await repo.findConnection(tx, user.accountId, id);
      if (!updated) throw new AppError('NOT_FOUND');
      return toApi(updated);
    });
  }

  // --- API-019 ------------------------------------------------------------------------------------------

  async remove(user: SessionUser, id: string, meta: RequestMeta): Promise<void> {
    const { db, auth } = this.deps;
    await db.transaction(async (tx) => {
      const current = await repo.findConnection(tx, user.accountId, id);
      if (!current) throw new AppError('NOT_FOUND');
      await repo.deleteConnection(tx, user.accountId, id);
      await deleteSecret(tx, user.accountId, current.secret_id); // the key is destroyed (RULE-050)
      await auth.activity(tx, user.accountId, 'key_removed', meta, {
        provider: current.provider,
        purpose: current.purpose,
      });
    });
  }

  // --- API-020 ------------------------------------------------------------------------------------------

  async test(user: SessionUser, id: string): Promise<ConnectionTestResult> {
    const { db, keyring, clock } = this.deps;
    const current = await repo.findConnection(db, user.accountId, id);
    if (!current) throw new AppError('NOT_FOUND');
    const apiKey = await revealSecret(db, keyring, user.accountId, current.secret_id);
    const result = await testApiKey(
      { provider: current.provider as AiProvider, apiKey, baseUrl: current.base_url },
      this.http(),
    );
    if (result.ok) {
      await repo.setStatus(db, user.accountId, id, 'active', clock.now());
      return { ok: true, errorCode: null, providerMessage: null };
    }
    // A rejected key stops being used (RULE-052); busy/timeouts leave the status unchanged.
    if (result.errorCode === 'AI_KEY_REJECTED') await repo.setStatus(db, user.accountId, id, 'invalid', null);
    if (result.errorCode === 'AI_OUT_OF_CREDIT')
      await repo.setStatus(db, user.accountId, id, 'out_of_credit', null);
    return { ok: false, errorCode: result.errorCode, providerMessage: result.providerMessage };
  }

  // --- API-021 ------------------------------------------------------------------------------------------

  /**
   * Models available through a connection (US-010), from the provider's free model-list call, cached for
   * 1 hour per connection. A rejected key marks the connection invalid (RULE-052).
   */
  async listModels(user: SessionUser, connectionId: string): Promise<ModelInfo[]> {
    const { db, keyring, clock } = this.deps;
    const current = await repo.findConnection(db, user.accountId, connectionId);
    if (!current) throw new AppError('NOT_FOUND');
    const now = clock.now();
    const cached = await repo.readModelCache(db, user.accountId, connectionId);
    // DEF-019: model pickers for chat connections offer chat models only, with known tool support.
    const forPurpose = (items: ModelInfo[]): ModelInfo[] =>
      current.purpose === 'chat'
        ? chatModels(items).map((m) => ({
            ...m,
            supportsTools: toolSupport(current.provider as AiProvider, m),
          }))
        : items;
    if (cached && now.getTime() - cached.fetchedAt.getTime() < MODEL_CACHE_TTL_MS) {
      return forPurpose((cached.models as { items: ModelInfo[] }).items);
    }
    const apiKey = await revealSecret(db, keyring, user.accountId, current.secret_id);
    const result = await fetchModels(
      { provider: current.provider as AiProvider, apiKey, baseUrl: current.base_url },
      this.http(),
    );
    if (!result.ok) {
      if (result.errorCode === 'AI_KEY_REJECTED')
        await repo.setStatus(db, user.accountId, connectionId, 'invalid', null);
      throw keyTestError(result);
    }
    await repo.writeModelCache(db, {
      accountId: user.accountId,
      connectionId,
      models: { items: result.models },
      fetchedAt: now,
    });
    return forPurpose(result.models);
  }

  // --- API-016 ------------------------------------------------------------------------------------------

  async startOpenRouter(
    user: SessionUser,
    input: { purpose: repo.Purpose; role: repo.Role },
    callbackBaseUrl: string,
  ): Promise<{ authUrl: string }> {
    const { db, keyring, clock, notices } = this.deps;
    await notices.assertAcknowledged(user.accountId, 'openrouter'); // RULE-012
    await this.assertSlotFree(user.accountId, input.purpose, input.role);
    const verifier = openrouter.createVerifier();
    const state = randomToken();
    const now = clock.now();
    await repo.insertPkceState(db, {
      stateHash: sha256Hex(state),
      accountId: user.accountId,
      sessionId: user.sessionId,
      verifier: sealToBlob(keyring, verifier, `pkce:${user.sessionId}`),
      purpose: input.purpose,
      role: input.role,
      expiresAt: new Date(now.getTime() + openrouter.PKCE_TTL_MS),
      now,
    });
    const callback = new URL(callbackBaseUrl);
    callback.searchParams.set('state', state); // OpenRouter appends `code`
    let url = openrouter.authUrl(callback.toString(), openrouter.challengeFor(verifier));
    if (this.deps.upstreamOrigin)
      url = url.replace(openrouter.OPENROUTER_ORIGIN, `${this.deps.upstreamOrigin}/openrouter`);
    return { authUrl: url };
  }

  // --- API-017 ------------------------------------------------------------------------------------------

  async completeOpenRouter(
    user: SessionUser,
    code: string,
    state: string,
    meta: RequestMeta,
  ): Promise<AiConnection> {
    const { db, keyring, clock } = this.deps;
    const pending = await repo.takePkceState(db, {
      stateHash: sha256Hex(state),
      accountId: user.accountId,
      sessionId: user.sessionId,
      now: clock.now(),
    });
    if (!pending) {
      throw new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'state', message: 'Unknown or expired state.' }],
      });
    }
    const verifier = openBlob(keyring, pending.verifier, `pkce:${user.sessionId}`).toString('utf8');
    const exchanged = await openrouter.exchangeCode(code, verifier, this.http());
    if (!exchanged.ok) throw new AppError('AI_KEY_REJECTED', { detail: 'OpenRouter did not issue a key.' });
    await this.assertSlotFree(user.accountId, pending.purpose, pending.role);
    const result = await testApiKey({ provider: 'openrouter', apiKey: exchanged.key }, this.http());
    if (!result.ok) throw keyTestError(result);
    return this.save(user, meta, {
      purpose: pending.purpose,
      role: pending.role,
      provider: 'openrouter',
      label: 'OpenRouter',
      apiKey: exchanged.key,
      baseUrl: null,
    });
  }
}
