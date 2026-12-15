import { randomUUID } from 'node:crypto';

import type { AuthAdmin, AuthFactor, AuthProvider, PasswordResult } from '@/modules/auth';
import { AppError } from '@/lib/errors';
import type { Clock } from '@/lib/time/clock';

import { newTotpSecret, verifyTotp } from './totp';

interface FakeUser {
  id: string;
  email: string;
  password: string;
  factors: (AuthFactor & { secret: string })[];
}

/**
 * In-memory Supabase Auth stand-in. No network. TOTP codes are checked with real RFC 6238 maths. Like GoTrue
 * (supabase/auth `mfa.go`): a verified factor can only be removed, and a new factor only enrolled next to a verified
 * one, with an AAL2 session; removing a verified factor downgrades the user's sessions to AAL1.
 */
export class FakeAuthProvider implements AuthProvider, AuthAdmin {
  readonly users = new Map<string, FakeUser>();
  private readonly tokens = new Map<string, string>(); // access token → user id
  private readonly aal2 = new Set<string>(); // access tokens whose session reached AAL2
  readonly calls: string[] = [];
  /** Test switch: the next `unenrollFactor` fails as if the provider were down. */
  failNextUnenroll = false;

  constructor(private readonly clock: Clock) {}

  async createUser(email: string, password: string) {
    const id = randomUUID();
    this.users.set(id, { id, email: email.toLowerCase(), password, factors: [] });
    return { userId: id };
  }

  /** Test helper: owner already has a verified TOTP factor; returns its secret. */
  addVerifiedFactor(userId: string): string {
    const secret = newTotpSecret();
    this.users.get(userId)!.factors.push({ id: randomUUID(), type: 'totp', status: 'verified', secret });
    return secret;
  }

  private userFor(token: string): FakeUser {
    const id = this.tokens.get(token);
    const user = id ? this.users.get(id) : undefined;
    if (!user) throw new Error('bad token');
    return user;
  }

  private publicFactors(user: FakeUser): AuthFactor[] {
    return user.factors.map(({ id, type, status }) => ({ id, type, status }));
  }

  async signInWithPassword(email: string, password: string): Promise<PasswordResult> {
    this.calls.push('signInWithPassword');
    const user = [...this.users.values()].find((u) => u.email === email.toLowerCase());
    if (!user || user.password !== password) return { ok: false };
    const token = randomUUID();
    this.tokens.set(token, user.id);
    return { ok: true, userId: user.id, accessToken: token, factors: this.publicFactors(user) };
  }

  async listFactors(accessToken: string): Promise<AuthFactor[]> {
    return this.publicFactors(this.userFor(accessToken));
  }

  async enrollTotp(accessToken: string) {
    this.calls.push('enrollTotp');
    const user = this.userFor(accessToken);
    if (user.factors.some((f) => f.status === 'verified') && !this.aal2.has(accessToken)) {
      throw new Error('AAL2 required to enroll a new factor');
    }
    user.factors = user.factors.filter((f) => f.status === 'verified');
    const secret = newTotpSecret();
    const id = randomUUID();
    user.factors.push({ id, type: 'totp', status: 'unverified', secret });
    return {
      factorId: id,
      otpauthUri: `otpauth://totp/MoaazTech%20Squad:${user.email}?secret=${secret}&issuer=MoaazTech%20Squad`,
    };
  }

  async verifyTotp(accessToken: string, factorId: string, code: string): Promise<boolean> {
    this.calls.push('verifyTotp');
    const factor = this.userFor(accessToken).factors.find((f) => f.id === factorId);
    if (!factor || !verifyTotp(factor.secret, code, this.clock.now())) return false;
    factor.status = 'verified';
    this.aal2.add(accessToken); // the provider session is now AAL2
    return true;
  }

  async verifyTotpForAal2(accessToken: string, factorId: string, code: string): Promise<string | null> {
    this.calls.push('verifyTotpForAal2');
    if (!(await this.verifyTotp(accessToken, factorId, code))) return null;
    const token = randomUUID();
    this.tokens.set(token, this.userFor(accessToken).id);
    this.aal2.add(token);
    return token;
  }

  async unenrollFactor(aal2AccessToken: string, factorId: string): Promise<void> {
    this.calls.push('unenrollFactor');
    if (this.failNextUnenroll) {
      this.failNextUnenroll = false;
      throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider error (503).' });
    }
    const user = this.userFor(aal2AccessToken);
    const factor = user.factors.find((f) => f.id === factorId);
    if (!factor) throw new Error('factor not found');
    if (factor.status === 'verified' && !this.aal2.has(aal2AccessToken)) {
      throw new Error('AAL2 required to unenroll verified factor');
    }
    user.factors = user.factors.filter((f) => f.id !== factorId);
    // DowngradeSessionsToAAL1
    for (const [token, id] of this.tokens) if (id === user.id) this.aal2.delete(token);
  }

  /** Like GoTrue's admin DELETE /admin/users/{id}/factors/{factorId} (secret key, no session or AAL needed). */
  async deleteFactorAsAdmin(userId: string, factorId: string): Promise<void> {
    this.calls.push('deleteFactorAsAdmin');
    const user = this.users.get(userId);
    if (!user) throw new Error('user not found');
    user.factors = user.factors.filter((f) => f.id !== factorId);
  }

  async signOut(accessToken: string): Promise<void> {
    this.calls.push('signOut');
    this.tokens.delete(accessToken);
    this.aal2.delete(accessToken);
  }

  /** Live provider sessions (tokens not signed out). */
  liveTokens(): number {
    return this.tokens.size;
  }

  secretOf(userId: string): string {
    return this.users.get(userId)!.factors.find((f) => f.status === 'verified')!.secret;
  }
}
