import { z } from 'zod';

import { CODE_OR_BACKUP_CODE } from '@/lib/backup-codes';
import { pageNumberSchema } from '@/lib/pagination';

import { STAFF_PERMISSIONS } from './types';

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
  code: z.string().regex(CODE_OR_BACKUP_CODE),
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

/** API-223 `StaffPasswordChangeRequest`. */
export const staffPasswordChangeSchema = z.strictObject({ newPassword, confirmPassword: newPassword });

/** API-224 `StaffPasswordResetRequest`. */
export const staffPasswordResetSchema = z.strictObject({ email: z.email().max(320) });
/** API-225 `StaffPasswordResetCompleteRequest`. */
export const staffPasswordResetCompleteSchema = z.strictObject({
  resetChallengeToken: staffSetupTokenSchema,
  emailCode: sixDigits,
  ...secondStep,
  newPassword,
  confirmPassword: newPassword,
});
export type StaffPasswordReset = z.output<typeof staffPasswordResetCompleteSchema>;

const subAdminRole = z.enum(['account_manager', 'operations']);
const permissions = z.array(z.enum(STAFF_PERMISSIONS)).max(STAFF_PERMISSIONS.length).optional();
/** A missing or empty reason is answered by the service with `REASON_REQUIRED` (RULE-117). */
const reason = z.string().max(500).optional();
export const staffMemberIdSchema = z.uuid();
/** API-181 `StaffCreate`. */
export const staffCreateSchema = z.strictObject({
  email: z.string().trim().pipe(z.email().max(320)),
  role: subAdminRole,
  permissions,
  reason,
});
export type StaffCreate = z.output<typeof staffCreateSchema>;
/** API-182 `StaffPatch`. */
export const staffPatchSchema = z.strictObject({ role: subAdminRole.optional(), permissions, reason });
export type StaffPatch = z.output<typeof staffPatchSchema>;
/** API-218 `StaffAppResetRequest`. */
export const staffAppResetSchema = z.strictObject({ reason });
/** API-183 query. */
export const staffRemoveQuerySchema = z.object({ reason });

/** API-184 query. */
export const auditListQuerySchema = z.object({
  actor: z.uuid().optional(),
  accountId: z.uuid().optional(),
  action: z.string().trim().max(60).optional(),
  outcome: z.enum(['done', 'refused']).optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  cursor: z.string().max(400).optional(),
  page: pageNumberSchema,
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type AuditListQuery = z.output<typeof auditListQuerySchema>;
