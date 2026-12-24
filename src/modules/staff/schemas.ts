import { z } from 'zod';

const accountState = z.enum(['read_only', 'active', 'deactivated', 'deleting']);
const cursor = z.string().max(400).optional();
const limit = z.coerce.number().int().min(1).max(100).default(20);

/** API-167 query. */
export const accountListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  state: accountState.optional(),
  type: z.enum(['individual', 'organization']).optional(),
  cursor,
  limit,
});
export type AccountListQuery = z.output<typeof accountListQuerySchema>;

/** API-170 query. */
export const memberListQuerySchema = z.object({ cursor, limit });
export type MemberListQuery = z.output<typeof memberListQuerySchema>;

/** API-204 query. */
export const planListQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

/**
 * API-172 `AccountStateChange`. A missing or empty reason is answered by the service with `REASON_REQUIRED` (RULE-117),
 * not as a malformed request.
 */
export const accountStateChangeSchema = z.strictObject({
  state: z.enum(['active', 'read_only', 'deactivated']),
  planId: z.uuid().optional(),
  reason: z.string().max(500).optional(),
});
export type AccountStateChange = z.output<typeof accountStateChangeSchema>;

/** API-227 `PlatformSettingsPatch`. */
export const platformSettingsPatchSchema = z
  .strictObject({
    automaticTrialStart: z.boolean().optional(),
    automaticTrialsPerDay: z.number().int().min(0).max(10_000).optional(),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((body) => body.automaticTrialStart !== undefined || body.automaticTrialsPerDay !== undefined, {
    message: 'nothing to change',
  });
export type PlatformSettingsPatch = z.output<typeof platformSettingsPatchSchema>;

/** API-233 query. An unknown time zone means UTC (RULE-141). */
export const dashboardQuerySchema = z.object({ timeZone: z.string().max(64).optional() });

export const staffAccountIdSchema = z.uuid();
