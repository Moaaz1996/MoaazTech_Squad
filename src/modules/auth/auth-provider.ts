import type { PasswordReason } from './password-policy';

/**
 * Port to the identity provider (Supabase Auth, ADR-004). The provider checks the password and the TOTP code of
 * the optional authenticator app; MoaazTech Squad keeps its own server-side session, e-mailed codes, lockout and
 * idle-timeout logic (CR-017).
 */
export interface AuthFactor {
  id: string;
  type: string; // 'totp'
  status: 'verified' | 'unverified';
}

/**
 * CR-017 (RULE-092, RULE-095): the identity provider's answer to a password update. A refusal under the provider's
 * own policy (Supabase `weak_password`, `same_password`) carries the reasons in the app's vocabulary. Any other
 * definite refusal (`400`, `401`, `403`, `404`, `422`: AAL2 required, a character-class rule the app does not have …)
 * is `{ ok: false, reasons: [] }`: the password was certainly NOT changed (SEC-031). No answer (network failure,
 * time-out, `408`, `409`, `429`, `5xx`) throws `SERVICE_UNAVAILABLE`: the result is unknown, and the service makes it
 * certain by sending the same update again (CR-018 RULE-099; replaces DEV-170).
 */
export type PasswordUpdate = { ok: true } | { ok: false; reasons: PasswordReason[] };

export type PasswordResult =
  { ok: true; userId: string; accessToken: string; factors: AuthFactor[] } | { ok: false };

export interface AuthProvider {
  signInWithPassword(email: string, password: string): Promise<PasswordResult>;
  listFactors(accessToken: string): Promise<AuthFactor[]>;
  enrollTotp(accessToken: string): Promise<{ factorId: string; otpauthUri: string }>;
  /** True when the code is correct for the factor (the provider session becomes AAL2). */
  verifyTotp(accessToken: string, factorId: string, code: string): Promise<boolean>;
  /**
   * CR-017 (API-117, API-118, EC-118): every factor of the user, read with the server-side admin key
   * (GET /admin/users/{id}/factors). Throws when the provider refuses.
   */
  listFactorsAsAdmin(userId: string): Promise<AuthFactor[]>;
  /**
   * SEC-020 (kept by CR-017): removes a factor with the server-side admin key (DELETE
   * /admin/users/{id}/factors/{factorId}). An already missing factor counts as removed. Throws when the provider
   * refuses.
   */
  deleteFactorAsAdmin(userId: string, factorId: string): Promise<void>;
  /**
   * CR-017 (ADR-004 amendment §5): a short provider session for the authenticator switch, which asks for no
   * password. Admin `POST /admin/generate_link` (type `magiclink`: returns a hashed token and sends no e-mail),
   * then `POST /verify` with that `token_hash`. Returns the access token; the caller uses it only for factor calls
   * and signs it out at once. Neither the hashed token nor the session ever leaves the server or is logged
   * (RULE-094). Throws when the provider refuses.
   */
  mintSession(email: string): Promise<string>;
  /**
   * CR-017: the user's own update (`PUT /user` with a provider session). Not used by API-124 since the B3 security
   * review (SEC-031: GoTrue refuses it with `insufficient_aal` for an AAL1 session when a factor is verified); kept
   * for the adapter contract tests. The provider signs out the user's other provider sessions.
   */
  updatePassword(accessToken: string, newPassword: string): Promise<PasswordUpdate>;
  /**
   * CR-017 forgot password (API-128) and change password (API-124, SEC-031): the admin update (`PUT /admin/users/{id}` with the secret key; no provider
   * session exists in a reset). The provider signs out every provider session of the user.
   */
  setPasswordAsAdmin(
    userId: string,
    newPassword: string,
    options?: { timeoutMs?: number },
  ): Promise<PasswordUpdate>;
  /**
   * CR-020 C2 (API-130, ADR-039 §1): a user whose address is not confirmed yet (`POST /admin/users` with
   * `email_confirm: false`; it cannot sign in and Supabase sends no e-mail). `null` = the provider definitely refused
   * (the address exists, or its own password policy); no answer throws `SERVICE_UNAVAILABLE`.
   */
  createUnconfirmedUser(email: string, password: string): Promise<{ userId: string } | null>;
  /** CR-020 C2 (API-131): the address is confirmed after the code was entered (`PUT /admin/users/{id}`). */
  confirmEmail(userId: string): Promise<void>;
  /** CR-020 C2 (SEC-061, W-C2b): removes a user who never finished a sign-up. Already gone counts as removed. */
  deleteUser(userId: string): Promise<void>;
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
