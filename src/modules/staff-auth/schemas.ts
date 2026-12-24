import { z } from 'zod';

const sixDigits = z.string().regex(/^[0-9]{6}$/);
export const staffSetupTokenSchema = z
  .string()
  .min(20)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
/** The service decides about every password rule at once (RULE-097); the schema only bounds the body. */
const newPassword = z.string().max(1024);

/** A 6-digit app code, or a backup code of 10 characters; the e-mailed code does not exist for staff (RULE-134). */
const secondStep = {
  method: z.enum(['totp', 'backup_code']),
  code: z.string().regex(/^([0-9]{6}|[0-9A-Za-z]{5}-?[0-9A-Za-z]{5})$/),
};

/** API-198 (the body of API-002). */
export const staffSignInSchema = z.strictObject({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});
/** API-199 `StaffMfaVerifyRequest`. */
export const staffMfaVerifySchema = z.strictObject({
  challengeToken: z.string().min(1).max(200),
  ...secondStep,
});
/** API-201 `StaffReauthRequest`. */
export const staffReauthSchema = z.strictObject({ password: z.string().min(1).max(256), ...secondStep });
/** API-214 `StaffSetupRequest`. */
export const staffSetupSchema = z.strictObject({
  setupToken: staffSetupTokenSchema,
  newPassword,
  confirmPassword: newPassword,
});
/** API-200 `StaffEmailCodeRequest`. */
export const staffEmailCodeSchema = z.strictObject({
  purpose: z.literal('staff_setup'),
  setupChallengeToken: staffSetupTokenSchema,
});
/** API-215 `StaffSetupVerifyRequest`. */
export const staffSetupVerifySchema = z.strictObject({
  setupChallengeToken: staffSetupTokenSchema,
  code: sixDigits,
  newPassword,
});
/** API-217 `StaffAppEnrolConfirmRequest`. */
export const staffAppConfirmSchema = z.strictObject({ factorId: z.uuid(), code: sixDigits });
