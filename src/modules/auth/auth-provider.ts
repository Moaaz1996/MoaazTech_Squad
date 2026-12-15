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
  { ok: true; userId: string; accessToken: string; factors: AuthFactor[] } | { ok: false };

export interface AuthProvider {
  signInWithPassword(email: string, password: string): Promise<PasswordResult>;
  listFactors(accessToken: string): Promise<AuthFactor[]>;
  enrollTotp(accessToken: string): Promise<{ factorId: string; otpauthUri: string }>;
  /** True when the code is correct for the factor (the provider session becomes AAL2). */
  verifyTotp(accessToken: string, factorId: string, code: string): Promise<boolean>;
  /**
   * CR-016 (API-117): like `verifyTotp`, but returns the new AAL2 access token the provider issues after a
   * correct code, or null for a wrong code. Removing a verified factor needs that AAL2 session.
   */
  verifyTotpForAal2(accessToken: string, factorId: string, code: string): Promise<string | null>;
  /**
   * CR-016 (API-117): removes a factor. A verified factor needs an AAL2 token (from `verifyTotpForAal2`); the
   * provider then downgrades the user's provider sessions to AAL1. Throws when the provider refuses.
   */
  unenrollFactor(aal2AccessToken: string, factorId: string): Promise<void>;
  /**
   * SEC-020 (CR-016 A5 review): removes a factor with the server-side admin key (DELETE
   * /admin/users/{id}/factors/{factorId}), for factors the app's setting says must not exist: a verified factor
   * left while the second factor is off (a half-finished API-119, or one enrolled directly at the provider) and
   * extra verified factors when turning off. An already missing factor counts as removed. Throws when the
   * provider refuses.
   */
  deleteFactorAsAdmin(userId: string, factorId: string): Promise<void>;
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

/** SEC-020: every verified TOTP factor (normally at most one). */
export function verifiedTotpFactors(factors: AuthFactor[]): AuthFactor[] {
  return factors.filter((f) => f.type === 'totp' && f.status === 'verified');
}
