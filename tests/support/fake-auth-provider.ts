import { randomUUID } from 'node:crypto';

import type { AuthAdmin, AuthFactor, AuthProvider, PasswordResult, PasswordUpdate } from '@/modules/auth';
import { AppError } from '@/lib/errors';
import type { Clock } from '@/lib/time/clock';

import { newTotpSecret, verifyTotp } from './totp';

interface FakeUser {
  id: string;
  email: string;
  password: string;
  factors: (AuthFactor & { secret: string })[];
  /** CR-020 C2: false = created by a sign-up whose code was not entered yet; such a user cannot sign in. */
  confirmed: boolean;
}

/**
 * In-memory Supabase Auth stand-in. No network. TOTP codes are checked with real RFC 6238 maths. Like GoTrue
 * (supabase/auth `mfa.go`): a new factor is only enrolled next to a verified one with an AAL2 session; the admin
 * key lists and removes factors without a session (CR-017 switch).
 */
export class FakeAuthProvider implements AuthProvider, AuthAdmin {
  readonly users = new Map<string, FakeUser>();
  private readonly tokens = new Map<string, string>(); // access token → user id
  private readonly aal2 = new Set<string>(); // access tokens whose session reached AAL2
  readonly calls: string[] = [];
  /** Test switches: the next admin call (list or delete factors) or session mint fails as if the provider were down. */
  failNext: 'admin' | 'mint' | 'password' | null = null;
  /** Test switch (CR-017 B3): the provider's own policy refuses every new password with these reasons. */
  refusePasswords: PasswordUpdate | null = null;
  /**
   * Test switch (CR-018 RULE-099): the next `remaining` admin password updates give **no answer** (they throw like a
   * time-out or a 5xx). `apply`: the provider still set the password before the answer was lost (EC-164); false: it
   * did not (EC-165, EC-166). `Infinity` = unreachable until the test changes it.
   */
  silentUpdates: { remaining: number; apply: boolean } | null = null;
  /** Every admin password update that reached the provider (answered or not); never logged anywhere else. */
  adminPasswordCalls = 0;
  mints = 0;

  constructor(
    private readonly clock: Clock,
    /** CR-020 C2: keeps `auth.users` of the test database in step with the provider, as in Supabase. */
    private readonly mirror?: {
      insert(user: { id: string; email: string; confirmed: boolean; at: Date }): Promise<void>;
      confirm(id: string, at: Date): Promise<void>;
      remove(id: string): Promise<void>;
    },
  ) {}

  /** Test switch: the next call fails as if the provider were down. */
  failNextSignUpCall: 'create' | 'confirm' | 'delete' | null = null;

  private maybeFailSignUp(call: 'create' | 'confirm' | 'delete') {
    if (this.failNextSignUpCall !== call) return;
    this.failNextSignUpCall = null;
    throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider error (503).' });
  }

  async createUnconfirmedUser(email: string, password: string): Promise<{ userId: string } | null> {
    this.calls.push('createUnconfirmedUser');
    this.maybeFailSignUp('create');
    if ([...this.users.values()].some((u) => u.email === email.toLowerCase())) return null;
    const id = randomUUID();
    this.users.set(id, { id, email: email.toLowerCase(), password, factors: [], confirmed: false });
    await this.mirror?.insert({ id, email: email.toLowerCase(), confirmed: false, at: this.clock.now() });
    return { userId: id };
  }

  async confirmEmail(userId: string): Promise<void> {
    this.calls.push('confirmEmail');
    this.maybeFailSignUp('confirm');
    const user = this.users.get(userId);
    if (!user) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider error (404).' });
    user.confirmed = true;
    await this.mirror?.confirm(userId, this.clock.now());
  }

  async deleteUser(userId: string): Promise<void> {
    this.calls.push('deleteUser');
    this.maybeFailSignUp('delete');
    this.users.delete(userId);
    await this.mirror?.remove(userId);
  }

  async createUser(email: string, password: string) {
    const id = randomUUID();
    this.users.set(id, { id, email: email.toLowerCase(), password, factors: [], confirmed: true });
    return { userId: id };
  }

  /** Test helper: owner already has a verified TOTP factor; returns its secret. */
  addVerifiedFactor(userId: string): string {
    const secret = newTotpSecret();
    this.users.get(userId)!.factors.push({ id: randomUUID(), type: 'totp', status: 'verified', secret });
    return secret;
  }

  private maybeFail(kind: 'admin' | 'mint' | 'password') {
    if (this.failNext !== kind) return;
    this.failNext = null;
    throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider error (503).' });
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
    if (!user || user.password !== password || !user.confirmed) return { ok: false };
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

  /** Like GoTrue's admin GET /admin/users/{id}/factors (secret key). */
  async listFactorsAsAdmin(userId: string): Promise<AuthFactor[]> {
    this.calls.push('listFactorsAsAdmin');
    this.maybeFail('admin');
    const user = this.users.get(userId);
    if (!user) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider error (404).' });
    return this.publicFactors(user);
  }

  /**
   * Like admin generate_link (magiclink, no e-mail) + verify token_hash: a fresh AAL1 session for the user. The
   * fake never sends anything; `mints` counts the sessions made this way.
   */
  async mintSession(email: string): Promise<string> {
    this.calls.push('mintSession');
    this.maybeFail('mint');
    const user = [...this.users.values()].find((u) => u.email === email.toLowerCase());
    if (!user) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider error (404).' });
    const token = randomUUID();
    this.tokens.set(token, user.id);
    this.mints += 1;
    return token;
  }

  /** Like GoTrue's admin DELETE /admin/users/{id}/factors/{factorId} (secret key, no session or AAL needed). */
  async deleteFactorAsAdmin(userId: string, factorId: string): Promise<void> {
    this.calls.push('deleteFactorAsAdmin');
    this.maybeFail('admin');
    const user = this.users.get(userId);
    if (!user) throw new Error('user not found');
    user.factors = user.factors.filter((f) => f.id !== factorId);
  }

  /**
   * Like GoTrue `PUT /user`: same password → `same_password`; the user's OTHER provider sessions
   * are signed out, this one stays.
   */
  async updatePassword(accessToken: string, newPassword: string): Promise<PasswordUpdate> {
    this.calls.push('updatePassword');
    this.maybeFail('password');
    const user = this.userFor(accessToken);
    // Like GoTrue `UserUpdate`: with a verified factor an AAL1 session cannot set the password (`401
    // insufficient_aal`), which the adapter returns as a definite refusal (SEC-031).
    if (user.factors.some((f) => f.status === 'verified') && !this.aal2.has(accessToken))
      return { ok: false, reasons: [] };
    if (this.refusePasswords) return this.refusePasswords;
    if (user.password === newPassword) return { ok: false, reasons: ['same_as_current'] };
    user.password = newPassword;
    for (const [token, id] of this.tokens)
      if (id === user.id && token !== accessToken) this.tokens.delete(token);
    return { ok: true };
  }

  /** Like GoTrue `PUT /admin/users/{id}` (CR-017 API-128): every provider session of the user is signed out. */
  async setPasswordAsAdmin(userId: string, newPassword: string): Promise<PasswordUpdate> {
    this.calls.push('setPasswordAsAdmin');
    this.adminPasswordCalls += 1;
    this.maybeFail('password');
    const user = this.users.get(userId);
    if (!user) throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider error (404).' });
    const silent = this.silentUpdates;
    if (silent && silent.remaining > 0) {
      silent.remaining -= 1;
      if (silent.apply && !this.refusePasswords) this.applyPassword(user, newPassword);
      throw new AppError('SERVICE_UNAVAILABLE', { detail: 'Identity provider error (504).' });
    }
    if (this.refusePasswords) return this.refusePasswords;
    this.applyPassword(user, newPassword);
    return { ok: true };
  }

  /** Like GoTrue's admin update: no same-password check; every provider session of the user ends. */
  private applyPassword(user: FakeUser, newPassword: string): void {
    user.password = newPassword;
    for (const [token, id] of this.tokens) if (id === user.id) this.tokens.delete(token);
  }

  /** Test helper (CR-017 TC-358): the password is set directly, as an operator would in the dashboard. */
  setPassword(userId: string, password: string): void {
    this.users.get(userId)!.password = password;
  }

  passwordOf(userId: string): string {
    return this.users.get(userId)!.password;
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

  /** Secret of a factor by id (verified or not), for the CR-017 switch tests. */
  secretOfFactor(userId: string, factorId: string): string {
    return this.users.get(userId)!.factors.find((f) => f.id === factorId)!.secret;
  }

  factorsOf(userId: string): AuthFactor[] {
    return this.publicFactors(this.users.get(userId)!);
  }
}
