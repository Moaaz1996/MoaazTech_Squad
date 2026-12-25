import { z } from 'zod';

const invitedRole = z.enum(['admin', 'member']);

/** API-153 `InvitationCreate` (RULE-108). */
export const invitationCreateSchema = z.strictObject({
  email: z.string().trim().max(320).pipe(z.email()),
  role: invitedRole,
});
export type InvitationCreate = z.output<typeof invitationCreateSchema>;

const part = (max: number) => z.number().int().min(0).max(max).nullable().optional();
/** API-231 `PlacePatch` (RULE-157): null is an equal part or no token limit; what is missing stays. */
export const placePatchSchema = z
  .strictObject({
    searchPart: part(100_000),
    taskPart: part(1000),
    tokenLimit: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'at least one field' });
export type PlacePatch = z.output<typeof placePatchSchema>;
export const placeIdSchema = z.uuid();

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
