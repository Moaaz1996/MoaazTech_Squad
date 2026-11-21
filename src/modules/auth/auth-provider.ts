/**
 * Port to the identity provider (Supabase Auth, ADR-004). The provider checks the password and the TOTP
 * second factor; MoaazTech Squad keeps its own server-side session, lockout and idle-timeout logic.
 */
export interface AuthFactor {
  id: string;
  type: string; // 'totp'
  status: 'verified' | 'unverified';
}

export type PasswordResult =
  | { ok: true; userId: string; accessToken: string; factors: AuthFactor[] }
  | { ok: false };

export interface AuthProvider {
  signInWithPassword(email: string, password: string): Promise<PasswordResult>;
  listFactors(accessToken: string): Promise<AuthFactor[]>;
  enrollTotp(accessToken: string): Promise<{ factorId: string; otpauthUri: string }>;
  /** True when the code is correct for the factor (the provider session becomes AAL2). */
  verifyTotp(accessToken: string, factorId: string, code: string): Promise<boolean>;
  /** Ends the provider session; we do not keep provider sessions after sign-in. */
  signOut(accessToken: string): Promise<void>;
}

/** Admin port used once by scripts/create-owner.ts (no sign-up page exists, RULE-065). */
export interface AuthAdmin {
  createUser(email: string, password: string): Promise<{ userId: string }>;
}

export function verifiedTotp(factors: AuthFactor[]): AuthFactor | undefined {
  return factors.find((f) => f.type === 'totp' && f.status === 'verified');
}
