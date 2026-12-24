import { z } from 'zod';

import { organizationNameSchema } from '@/lib/account-name';
import { isValidTimeZone } from '@/lib/time/zones';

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

// --- CR-017 slice B3: change password and forgot password -------------------------------------------------

/**
 * New passwords: the policy (CR-018 RULE-097, the shared definition in `src/lib/password-policy.ts`) is checked by
 * the service so every failed rule comes back at once as `422 PASSWORD_TOO_WEAK` with `reasons`, also an empty value
 * (`required`); the schema only bounds the body (DEV-168, kept). A password is never echoed in a validation error
 * (toFieldErrors). Nothing is trimmed.
 */
const newPassword = z.string().max(1024);

/** CR-018 RULE-098: the confirm field is sent and compared on the server (`confirm_mismatch`). */
const confirmPassword = z.string().max(1024);
const resetEmail = z.preprocess((v) => (typeof v === 'string' ? v.trim() : v), z.email().max(254));

/** API-122 `ChangePasswordRequest` (CR-018: `confirmPassword` required since B3b). */
export const changePasswordRequestSchema = z.strictObject({
  currentPassword: z.string().min(1).max(256),
  newPassword,
  confirmPassword,
});

/** API-124 `ConfirmPasswordChangeRequest` (the new password is bound to API-122 by a keyed hash; no confirm). */
export const confirmPasswordChangeRequestSchema = z.strictObject({
  changeToken: z.string().min(1).max(200),
  method: signInMethod,
  code: sixDigits,
  newPassword,
});

/** API-125 `PasswordResetRequest` (the address is trimmed; compared case-insensitively). */
export const passwordResetRequestSchema = z.strictObject({ email: resetEmail });

/** API-126 `PasswordResetVerifyRequest`. */
export const passwordResetVerifyRequestSchema = z.strictObject({ email: resetEmail, code: sixDigits });

/** API-127 `PasswordResetAppCodeRequest`. */
export const passwordResetAppCodeRequestSchema = z.strictObject({
  resetToken: z.string().min(1).max(200),
  code: sixDigits,
});

/** API-128 `PasswordResetCompleteRequest` (CR-018: `confirmPassword` required since B3b). */
export const passwordResetCompleteRequestSchema = z.strictObject({
  resetToken: z.string().min(1).max(200),
  newPassword,
  confirmPassword,
});

/** API-129 `PasswordSaveStatusRequest` (CR-018 RULE-099). */
export const passwordSaveStatusRequestSchema = z.strictObject({
  saveToken: z.string().min(1).max(128),
});

// --- CR-020 slice C2: sign-up (API-130, API-131) -----------------------------------------------------------

const accountType = z.enum(['individual', 'organization']);

/** `organizationName` is needed for an organization and refused for an individual account (RULE-101). */
export function organizationNameMatches(
  body: { accountType: 'individual' | 'organization'; organizationName?: string },
  ctx: z.RefinementCtx,
): void {
  if ((body.accountType === 'organization') === (body.organizationName !== undefined)) return;
  ctx.addIssue({
    code: 'custom',
    path: ['organizationName'],
    message: 'only and always for an organization',
  });
}

/** API-130 `SignUpRequest`. The password rules come from the service, every failed one at once (RULE-097). */
export const signUpRequestSchema = z
  .strictObject({
    email: resetEmail,
    password: newPassword,
    accountType: accountType.optional(),
    organizationName: organizationNameSchema.optional(),
    // CR-020 C2b (RULE-108): from an invitation link, instead of the account type.
    invitationToken: z
      .string()
      .min(20)
      .max(128)
      .regex(/^[A-Za-z0-9_-]+$/)
      .optional(),
    uiLanguage: z.enum(['ar', 'en']),
    timeZone: z.string().max(64).refine(isValidTimeZone).optional(),
    acceptTerms: z.literal(true),
    botToken: z.string().min(1).max(2048),
  })
  .superRefine((body, ctx) => {
    if ((body.accountType === undefined) === (body.invitationToken === undefined))
      ctx.addIssue({ code: 'custom', path: ['accountType'], message: 'an account type or an invitation' });
    organizationNameMatches({ ...body, accountType: body.accountType ?? 'individual' }, ctx);
  });
export type SignUpInput = z.output<typeof signUpRequestSchema>;

/** API-131 `SignUpVerifyRequest`. */
export const signUpVerifyRequestSchema = z.strictObject({
  signUpToken: z.string().min(1).max(128),
  code: sixDigits,
});
