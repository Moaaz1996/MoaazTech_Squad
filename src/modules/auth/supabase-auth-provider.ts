import { AppError } from '@/lib/errors';

import type { AuthAdmin, AuthFactor, AuthProvider, PasswordResult } from './auth-provider';

/**
 * Supabase Auth (GoTrue REST API) adapter. Endpoints: POST /token?grant_type=password, GET /user,
 * POST /factors, DELETE /factors/{id}, POST /factors/{id}/challenge, POST /factors/{id}/verify,
 * POST /logout, POST /admin/users, GET /admin/users/{id}/factors, DELETE /admin/users/{id}/factors/{factorId},
 * POST /admin/generate_link + POST /verify (CR-017 server-side session for the authenticator switch). Every call
 * has a timeout. Passwords, codes and tokens are never logged.
 */
export interface SupabaseAuthConfig {
  url: string; // project URL, e.g. https://xyz.supabase.co
  secretKey: string; // server-side key (Vercel secret)
  fetch?: typeof fetch;
  timeoutMs?: number;
  issuer?: string;
}

interface RawFactor {
  id: string;
  factor_type?: string;
  status?: string;
}

export const TOTP_ISSUER = 'MoaazTech Squad';

export class SupabaseAuthProvider implements AuthProvider, AuthAdmin {
  private readonly base: string;
  private readonly doFetch: typeof fetch;
  private readonly timeoutMs: number;
  private readonly issuer: string;

  constructor(private readonly config: SupabaseAuthConfig) {
    this.base = `${config.url.replace(/\/+$/, '')}/auth/v1`;
    this.doFetch = config.fetch ?? fetch;
    this.timeoutMs = config.timeoutMs ?? 10_000;
    this.issuer = config.issuer ?? TOTP_ISSUER;
  }

  private async call(
    path: string,
    init: { method: string; body?: unknown; accessToken?: string; admin?: boolean },
  ) {
    const headers: Record<string, string> = {
      apikey: this.config.secretKey,
      'content-type': 'application/json',
    };
    if (init.accessToken) headers.authorization = `Bearer ${init.accessToken}`;
    // Legacy service-role keys are JWTs and must also be sent as a bearer token for admin calls.
    else if (init.admin && !this.config.secretKey.startsWith('sb_secret_')) {
      headers.authorization = `Bearer ${this.config.secretKey}`;
    }
    try {
      return await this.doFetch(`${this.base}${path}`, {
        method: init.method,
        headers,
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal: AbortSignal.timeout(this.timeoutMs),
        cache: 'no-store',
      });
    } catch (error) {
      throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider unreachable.', cause: error });
    }
  }

  private static async json<T>(res: Response): Promise<T> {
    return (await res.json()) as T;
  }

  private static unavailable(res: Response): AppError {
    return new AppError('SERVICE_UNAVAILABLE', { detail: `Identity provider error (${res.status}).` });
  }

  private static factors(raw: RawFactor[] | null | undefined): AuthFactor[] {
    return (raw ?? []).map((f) => ({
      id: f.id,
      type: f.factor_type ?? 'unknown',
      status: f.status === 'verified' ? 'verified' : 'unverified',
    }));
  }

  async signInWithPassword(email: string, password: string): Promise<PasswordResult> {
    const res = await this.call('/token?grant_type=password', { method: 'POST', body: { email, password } });
    if (res.status === 400 || res.status === 401 || res.status === 422) return { ok: false };
    if (!res.ok) throw SupabaseAuthProvider.unavailable(res);
    const body = await SupabaseAuthProvider.json<{
      access_token: string;
      user: { id: string; factors?: RawFactor[] };
    }>(res);
    return {
      ok: true,
      userId: body.user.id,
      accessToken: body.access_token,
      factors: SupabaseAuthProvider.factors(body.user.factors),
    };
  }

  async listFactors(accessToken: string): Promise<AuthFactor[]> {
    const res = await this.call('/user', { method: 'GET', accessToken });
    if (!res.ok) throw SupabaseAuthProvider.unavailable(res);
    const body = await SupabaseAuthProvider.json<{ factors?: RawFactor[] }>(res);
    return SupabaseAuthProvider.factors(body.factors);
  }

  async enrollTotp(accessToken: string): Promise<{ factorId: string; otpauthUri: string }> {
    // Remove abandoned, unverified enrolments first (a friendly-name conflict would block a retry).
    for (const factor of await this.listFactors(accessToken)) {
      if (factor.type === 'totp' && factor.status === 'unverified') {
        await this.call(`/factors/${encodeURIComponent(factor.id)}`, { method: 'DELETE', accessToken });
      }
    }
    const res = await this.call('/factors', {
      method: 'POST',
      accessToken,
      body: { factor_type: 'totp', friendly_name: this.issuer, issuer: this.issuer },
    });
    if (!res.ok) throw SupabaseAuthProvider.unavailable(res);
    const body = await SupabaseAuthProvider.json<{ id: string; totp?: { uri?: string } }>(res);
    if (!body.totp?.uri) throw SupabaseAuthProvider.unavailable(res);
    return { factorId: body.id, otpauthUri: body.totp.uri };
  }

  async verifyTotp(accessToken: string, factorId: string, code: string): Promise<boolean> {
    return (await this.challengeAndVerify(accessToken, factorId, code)) !== null;
  }

  /** The successful verify response, or null for a wrong or expired code (POST challenge, POST verify). */
  private async challengeAndVerify(
    accessToken: string,
    factorId: string,
    code: string,
  ): Promise<Response | null> {
    const id = encodeURIComponent(factorId);
    const challenge = await this.call(`/factors/${id}/challenge`, { method: 'POST', accessToken, body: {} });
    if (challenge.status === 404 || challenge.status === 422) return null;
    if (!challenge.ok) throw SupabaseAuthProvider.unavailable(challenge);
    const { id: challengeId } = await SupabaseAuthProvider.json<{ id: string }>(challenge);
    const verify = await this.call(`/factors/${id}/verify`, {
      method: 'POST',
      accessToken,
      body: { challenge_id: challengeId, code },
    });
    if (verify.ok) return verify;
    if (verify.status === 400 || verify.status === 422) return null;
    throw SupabaseAuthProvider.unavailable(verify);
  }

  /** CR-017: GET /admin/users/{id}/factors with the secret key (every factor, verified or not). */
  async listFactorsAsAdmin(userId: string): Promise<AuthFactor[]> {
    const res = await this.call(`/admin/users/${encodeURIComponent(userId)}/factors`, {
      method: 'GET',
      admin: true,
    });
    if (!res.ok) throw SupabaseAuthProvider.unavailable(res);
    const body = await SupabaseAuthProvider.json<RawFactor[] | null>(res);
    return SupabaseAuthProvider.factors(Array.isArray(body) ? body : []);
  }

  /**
   * CR-017 (ADR-004 amendment §5): admin `POST /admin/generate_link` with type `magiclink` returns `hashed_token`
   * (GoTrue `adminGenerateLink` sends no e-mail and does not call the Send Email Hook; checked in the supabase/auth
   * source through Context7 on 2026-12-15), then `POST /verify` with only `type` and `token_hash` exchanges it for a
   * session. The response bodies also hold an e-mail OTP and a refresh token: they are read into memory only and
   * never logged or returned (RULE-094).
   */
  async mintSession(email: string): Promise<string> {
    const link = await this.call('/admin/generate_link', {
      method: 'POST',
      admin: true,
      body: { type: 'magiclink', email },
    });
    if (!link.ok) throw SupabaseAuthProvider.unavailable(link);
    const { hashed_token: tokenHash } = await SupabaseAuthProvider.json<{ hashed_token?: string }>(link);
    if (!tokenHash) throw SupabaseAuthProvider.unavailable(link);
    const verify = await this.call('/verify', {
      method: 'POST',
      body: { type: 'magiclink', token_hash: tokenHash },
    });
    if (!verify.ok) throw SupabaseAuthProvider.unavailable(verify);
    const { access_token: accessToken } = await SupabaseAuthProvider.json<{ access_token?: string }>(verify);
    if (!accessToken) throw SupabaseAuthProvider.unavailable(verify);
    return accessToken;
  }

  /** SEC-020: DELETE /admin/users/{id}/factors/{factorId} with the secret key; 404 (already gone) is fine. */
  async deleteFactorAsAdmin(userId: string, factorId: string): Promise<void> {
    const res = await this.call(
      `/admin/users/${encodeURIComponent(userId)}/factors/${encodeURIComponent(factorId)}`,
      { method: 'DELETE', admin: true },
    );
    if (!res.ok && res.status !== 404) throw SupabaseAuthProvider.unavailable(res);
  }

  async signOut(accessToken: string): Promise<void> {
    try {
      await this.call('/logout?scope=local', { method: 'POST', accessToken });
    } catch {
      // Best effort: the provider token expires on its own; our session is what grants access.
    }
  }

  async createUser(email: string, password: string): Promise<{ userId: string }> {
    const res = await this.call('/admin/users', {
      method: 'POST',
      admin: true,
      body: { email, password, email_confirm: true },
    });
    if (!res.ok)
      throw new AppError('CONFLICT', { detail: `Could not create the owner user (${res.status}).` });
    const body = await SupabaseAuthProvider.json<{ id: string }>(res);
    return { userId: body.id };
  }
}
