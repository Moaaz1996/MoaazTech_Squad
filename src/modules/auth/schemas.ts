import { z } from 'zod';

/** Request bodies (openapi.yaml components/schemas). */
export const signInRequestSchema = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});

const sixDigits = z.string().regex(/^[0-9]{6}$/);
const signInMethod = z.enum(['email', 'totp']);

/** API-003 `MfaVerifyRequest` (CR-017 B1): the method is always sent; recovery codes no longer exist (Q-7). */
export const mfaVerifyRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
  method: signInMethod,
  code: sixDigits,
});

/** API-120 `SignInEmailCodeRequest` (CR-017). */
export const signInEmailCodeRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
});

/** API-121 `EmailCodeRequest` (CR-017). `change_password` needs the `changeToken` of API-122 (slice B3). */
export const emailCodeRequestSchema = z.strictObject({
  purpose: z.enum(['reauthenticate', 'change_password']),
  changeToken: z.string().min(1).max(200).optional(),
});

/** API-007 `ReauthRequest` (CR-017 B1, RULE-089): password and a code, always. */
export const reauthRequestSchema = z.strictObject({
  password: z.string().min(1).max(256),
  method: signInMethod,
  code: sixDigits,
});

/** API-119 `MfaEnableConfirmRequest`. API-117 and API-118 take no body (CR-017 Q-10, Q-11). */
export const mfaEnableConfirmRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
  factorId: z.uuid(),
  code: sixDigits,
});
