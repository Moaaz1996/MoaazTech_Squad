import { randomUUID } from 'node:crypto';

import type { AuthAdmin, AuthFactor, AuthProvider, PasswordResult } from '@/modules/auth';
import type { Clock } from '@/lib/time/clock';

import { newTotpSecret, verifyTotp } from './totp';

interface FakeUser {
  id: string;
  email: string;
  password: string;
  factors: (AuthFactor & { secret: string })[];
}

/** In-memory Supabase Auth stand-in. No network. TOTP codes are checked with real RFC 6238 maths. */
export class FakeAuthProvider implements AuthProvider, AuthAdmin {
  readonly users = new Map<string, FakeUser>();
  private readonly tokens = new Map<string, string>(); // access token → user id
  readonly calls: string[] = [];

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
    const user = this.userFor(accessToken);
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
    return true;
  }

  async signOut(accessToken: string): Promise<void> {
    this.tokens.delete(accessToken);
  }

  secretOf(userId: string): string {
    return this.users.get(userId)!.factors.find((f) => f.status === 'verified')!.secret;
  }
}
