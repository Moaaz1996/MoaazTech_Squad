import { z } from 'zod';

import { parseReference } from '@/lib/error-reference';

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

const reason = z.string().max(500).default('');
const planName = z.string().trim().min(1).max(60);
const trialDays = z.number().int().min(1).max(365);
const planLimitsSchema = z.strictObject({
  seatLimit: z.number().int().min(1).max(10_000),
  enabledAgentLimit: z.number().int().min(1).max(100),
  invitationsPerDay: z.number().int().min(0).max(50),
  storageQuotaBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  activeTaskLimit: z.number().int().min(0).max(1000),
  platformSearchMonthlyLimit: z.number().int().min(0).max(100_000),
  /** CR-021 (RULE-139): a personal or member plan only; null or missing is no limit. */
  monthlyTokenLimit: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).nullable().optional(),
});
/** RULE-145: every agent that is open to all, or the listed ones in this order. */
const planAgentsSchema = z
  .strictObject({ all: z.boolean(), agentIds: z.array(z.uuid()).max(100) })
  .refine(({ agentIds }) => new Set(agentIds).size === agentIds.length, {
    path: ['agentIds'],
    message: 'an agent is in the list twice',
  })
  .refine(({ all, agentIds }) => all === (agentIds.length === 0), {
    path: ['agentIds'],
    message: 'a plan has all agents or a list with at least one (EC-277)',
  });

/** API-205 `PlanCreate`. */
export const planCreateSchema = z
  .strictObject({
    code: z.string().regex(/^[a-z0-9-]{2,40}$/),
    nameEn: planName,
    nameAr: planName,
    kind: z.enum(['trial', 'paid']),
    accountType: z.enum(['individual', 'organization', 'member']),
    trialDays: trialDays.optional(),
    isDefaultTrial: z.boolean().default(false),
    limits: planLimitsSchema,
    agents: planAgentsSchema.optional(),
    memberPlanId: z.uuid().optional(),
    reason,
  })
  // RULE-139: a member plan is what one person of a team may use; the agents belong to the plan of the team.
  .refine((plan) => (plan.accountType === 'member') === (plan.agents === undefined), {
    path: ['agents'],
    message: 'needed for a personal and a team plan, and only there',
  })
  .refine((plan) => (plan.accountType === 'organization') === (plan.memberPlanId !== undefined), {
    path: ['memberPlanId'],
    message: 'needed for a team plan, and only there',
  })
  .refine((plan) => (plan.kind === 'trial') === (plan.trialDays !== undefined), {
    path: ['trialDays'],
    message: 'needed for a trial plan, and only there',
  })
  .refine((plan) => plan.kind === 'paid' || plan.accountType === 'individual', {
    path: ['kind'],
    message: 'only a personal account has a trial (RULE-138)',
  });
export type PlanCreate = z.output<typeof planCreateSchema>;

/** API-206 `PlanPatch`. */
export const planPatchSchema = z
  .strictObject({
    nameEn: planName.optional(),
    nameAr: planName.optional(),
    trialDays: trialDays.optional(),
    isDefaultTrial: z.boolean().optional(),
    limits: planLimitsSchema.optional(),
    agents: planAgentsSchema.optional(),
    memberPlanId: z.uuid().optional(),
    archived: z.boolean().optional(),
    reason,
  })
  .refine((body) => Object.keys(body).length > 1, { message: 'nothing to change' });
export type PlanPatch = z.output<typeof planPatchSchema>;

/** API-246 `AccountAgentSwap`. */
export const accountAgentSwapSchema = z.strictObject({
  removeAgentId: z.uuid(),
  addAgentId: z.uuid(),
  reason,
});
export type AccountAgentSwap = z.output<typeof accountAgentSwapSchema>;

const ownLimit = (min: number, max: number) => z.number().int().min(min).max(max).nullable().optional();
/** API-173 `LimitsChange`: null follows the plan, a missing limit stays as it is. */
export const accountLimitsChangeSchema = z.strictObject({
  limits: z.strictObject({
    seats: ownLimit(1, 10_000),
    storageBytes: ownLimit(0, Number.MAX_SAFE_INTEGER),
    activeTasks: ownLimit(0, 1000),
    agents: ownLimit(1, 100),
    invitationsPerDay: ownLimit(0, 50),
    platformSearchesPerMonth: ownLimit(0, 100_000),
  }),
  reason,
});
export type AccountLimitsChange = z.output<typeof accountLimitsChangeSchema>;

/** API-207 `SubscriptionChange`. */
export const subscriptionChangeSchema = z.strictObject({
  planId: z.uuid(),
  endsAt: z.iso.datetime({ offset: true }).nullable().optional(),
  reason,
});
export type SubscriptionChange = z.output<typeof subscriptionChangeSchema>;

/** API-232 `PlacesChange`. */
export const placesChangeSchema = z.strictObject({
  places: z
    .array(z.strictObject({ placeId: z.uuid(), memberPlanId: z.uuid() }))
    .min(1)
    .max(500),
  reason,
});
export type PlacesChange = z.output<typeof placesChangeSchema>;

/** API-178 query. */
export const loginQuerySchema = z.object({ email: z.string().trim().min(3).max(320) });
export const loginUserIdSchema = z.uuid();
/** API-179 `LoginStateChange`. */
export const loginStateChangeSchema = z.strictObject({ state: z.enum(['active', 'deactivated']), reason });
export type LoginStateChange = z.output<typeof loginStateChangeSchema>;

/** API-174 `KnowledgeAccessRequest`. */
export const knowledgeAccessSchema = z.strictObject({ accountId: z.uuid(), reason });
/** API-175 query. */
export const knowledgeListQuerySchema = z.object({ grantId: z.uuid(), cursor, limit });
export type KnowledgeListQuery = z.output<typeof knowledgeListQuerySchema>;
/** API-176, API-177 query. */
export const knowledgeGrantQuerySchema = z.object({ grantId: z.uuid() });
export const knowledgeIdSchema = z.uuid();

/** API-233 query. An unknown time zone means UTC (RULE-141). */
export const dashboardQuerySchema = z.object({ timeZone: z.string().max(64).optional() });

export const staffAccountIdSchema = z.uuid();
export const planIdSchema = z.uuid();

const isoInstant = z.iso.datetime({ offset: true });
/** API-185 query. The reference may be typed in small letters or without its hyphen. */
export const errorLogQuerySchema = z.object({
  reference: z
    .string()
    .max(20)
    .transform((text, ctx) => {
      const reference = parseReference(text);
      if (reference) return reference;
      ctx.addIssue({ code: 'custom', message: 'Invalid reference.' });
      return z.NEVER;
    })
    .optional(),
  accountId: z.uuid().optional(),
  userId: z.uuid().optional(),
  action: z.string().min(1).max(80).optional(),
  code: z.string().min(1).max(60).optional(),
  from: isoInstant.optional(),
  to: isoInstant.optional(),
  cursor,
  limit: z.coerce.number().int().min(1).max(50).default(50),
});
export type ErrorLogQuery = z.output<typeof errorLogQuerySchema>;

/** API-171 query: whole days; without them the last 30 days. */
export const agentUsageQuerySchema = z
  .object({ from: z.iso.date().optional(), to: z.iso.date().optional(), cursor, limit })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    message: 'The end is before the start.',
  });
export type AgentUsageQuery = z.output<typeof agentUsageQuerySchema>;
