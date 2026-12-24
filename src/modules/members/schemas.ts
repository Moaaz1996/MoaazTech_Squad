import { z } from 'zod';

const invitedRole = z.enum(['admin', 'member']);

/** API-153 `InvitationCreate` (RULE-108). */
export const invitationCreateSchema = z.strictObject({
  email: z.string().trim().max(320).pipe(z.email()),
  role: invitedRole,
});

/** API-149 `MemberRolePatch`: ownership moves only by a transfer (RULE-110). */
export const memberRolePatchSchema = z.strictObject({ role: invitedRole });

/** API-156 `OwnershipTransferRequest`. */
export const ownershipTransferRequestSchema = z.strictObject({ toUserId: z.uuid() });

export const memberIdSchema = z.uuid();
export const invitationIdSchema = z.uuid();
/** The token of the e-mailed link: 32 random bytes in base64url (or anything else, which finds nothing). */
export const invitationTokenSchema = z
  .string()
  .min(20)
  .max(128)
  .regex(/^[A-Za-z0-9_-]+$/);
