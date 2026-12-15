import { z } from 'zod';

/** Request bodies (openapi.yaml components/schemas). */
export const signInRequestSchema = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});

export const mfaVerifyRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
  code: z.string().regex(/^([0-9]{6}|[A-Z0-9]{4}-[A-Z0-9]{4})$/),
});

export const mfaEnrollRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
});

export const mfaEnrollConfirmRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
  factorId: z.uuid(),
  code: z.string().regex(/^[0-9]{6}$/),
});

/**
 * API-007 `ReauthRequest`. CR-016 (RULE-088): `code` is optional in the schema; the service requires it while the
 * second factor is on (400 on `code` when missing) and ignores it when the factor is off.
 */
export const reauthRequestSchema = z.strictObject({
  password: z.string().min(1).max(256),
  code: z
    .string()
    .regex(/^[0-9]{6}$/)
    .optional(),
});

/**
 * API-117 (CR-016, Q-13): the same `ReauthRequest` body, but the current 6-digit code is always required. A
 * recovery code (`ABCD-1234`) does not match and is refused with 400 before any password check.
 */
export const disableSecondFactorRequestSchema = z.strictObject({
  password: z.string().min(1).max(256),
  code: z.string().regex(/^[0-9]{6}$/),
});

/** API-118 `MfaEnableRequest` (CR-016). */
export const mfaEnableRequestSchema = z.strictObject({
  password: z.string().min(1).max(256),
});

/** API-119 `MfaEnableConfirmRequest` (CR-016). */
export const mfaEnableConfirmRequestSchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
  factorId: z.uuid(),
  code: z.string().regex(/^[0-9]{6}$/),
});
