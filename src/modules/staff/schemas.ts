import { z } from 'zod';

import { PLATFORM_CURRENCY } from '@/lib/currency';
import type { BillingPeriod } from '@/lib/price';
import { parseReference } from '@/lib/error-reference';
import { LOCALES } from '@/lib/i18n/config';
import { pageNumberSchema } from '@/lib/pagination';

import { DAILY_SUMMARY_TOPICS } from './daily-summary';

const accountState = z.enum(['read_only', 'active', 'deactivated', 'deleting']);
const cursor = z.string().max(400).optional();
const limit = z.coerce.number().int().min(1).max(100).default(20);
const page = pageNumberSchema;

/** API-167 query. */
export const accountListQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  state: accountState.optional(),
  type: z.enum(['individual', 'organization']).optional(),
  cursor,
  page,
  limit,
});
export type AccountListQuery = z.output<typeof accountListQuerySchema>;

/** API-170 query. */
export const memberListQuerySchema = z.object({ cursor, page, limit });
export type MemberListQuery = z.output<typeof memberListQuerySchema>;

/** API-204 query. */
export const planListQuerySchema = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});

/** RULE-159 (EC-316, EC-318): a paid plan is given for a period, at the price that was shown. The database checks both. */
export const BILLING_PERIODS = ['month', 'year'] as const satisfies readonly BillingPeriod[];
/** US cents. */
const amountMinor = z.int().min(0).max(1_000_000_000);
const agreedPrice = {
  period: z.enum(BILLING_PERIODS).optional(),
  expectedPriceMinor: amountMinor.optional(),
};

/**
 * API-172 `AccountStateChange`. A missing or empty reason is answered by the service with `REASON_REQUIRED` (RULE-117),
 * not as a malformed request.
 */
export const accountStateChangeSchema = z.strictObject({
  state: z.enum(['active', 'read_only', 'deactivated']),
  planId: z.uuid().optional(),
  ...agreedPrice,
  reason: z.string().max(500).optional(),
});
export type AccountStateChange = z.output<typeof accountStateChangeSchema>;

/** RULE-117: the trial start and the daily summary need a reason, the contact address does not (CR-031). */
const needsReason = (patch: {
  automaticTrialStart?: unknown;
  automaticTrialsPerDay?: unknown;
  dailySummary?: unknown;
}) =>
  [patch.automaticTrialStart, patch.automaticTrialsPerDay, patch.dailySummary].some((v) => v !== undefined);

/** CR-035: only apps that are built; the database also knows the later ones. */
export const APP_NAMES = [
  'microsoft_files',
  'microsoft_calendar',
  'microsoft_mail',
  'google_files',
  'google_calendar',
] as const;
export type AppName = (typeof APP_NAMES)[number];

/** API-227 `PlatformSettingsPatch`. */
export const platformSettingsPatchSchema = z
  .strictObject({
    automaticTrialStart: z.boolean().optional(),
    automaticTrialsPerDay: z.number().int().min(0).max(10_000).optional(),
    /** DEV-261: the daily summary, always all of it. */
    dailySummary: z
      .strictObject({
        enabled: z.boolean(),
        /** On the clock in Riyadh, at a full or a half hour. */
        time: z.string().regex(/^([01]\d|2[0-3]):(00|30)$/),
        topics: z
          .array(z.enum(DAILY_SUMMARY_TOPICS))
          .min(1)
          .max(DAILY_SUMMARY_TOPICS.length)
          .refine((topics) => new Set(topics).size === topics.length, {
            message: 'a topic is in the list twice',
          }),
        language: z.enum(LOCALES),
      })
      .optional(),
    /** CR-031: the address on the landing page; null takes it away. */
    contactEmail: z.string().trim().max(254).pipe(z.email()).nullable().optional(),
    /** CR-036 (RULE-173): Microsoft Teams open for customers. */
    teamsChannel: z.boolean().optional(),
    /** CR-035 (API-267, RULE-155): the whole list of the open apps. */
    openApps: z.array(z.enum(APP_NAMES)).max(APP_NAMES.length).optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .refine(
    (patch) =>
      patch.contactEmail !== undefined ||
      patch.teamsChannel !== undefined ||
      patch.openApps !== undefined ||
      needsReason(patch),
    { message: 'nothing to change' },
  )
  .refine((patch) => patch.reason !== undefined || !needsReason(patch), {
    path: ['reason'],
    message: 'needed for everything but the contact address, Teams and the apps (RULE-117)',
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
  /** In a team plan these two are the totals of the team (RULE-157). */
  activeTaskLimit: z.number().int().min(0).max(1000),
  platformSearchMonthlyLimit: z.number().int().min(0).max(100_000),
  /** A personal plan only (RULE-157); null or missing is no limit. */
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

/** RULE-159: a period without a price cannot be given; a period that is left out keeps its price. */
const planPricesSchema = z.strictObject({
  month: amountMinor.nullable().optional(),
  year: amountMinor.nullable().optional(),
});
/** RULE-160: whole days on the clock in Riyadh, the last one included. */
const discountFields = { percent: z.int().min(1).max(100), startsOn: z.iso.date(), endsOn: z.iso.date() };
const inOrder = ({ startsOn, endsOn }: { startsOn: string; endsOn: string }) => startsOn <= endsOn;
const DAYS_IN_ORDER = { path: ['endsOn'], message: 'the last day is before the first' };
const planDiscountSchema = z
  .strictObject({ ...discountFields, appliesTo: z.enum([...BILLING_PERIODS, 'both']) })
  .refine(inOrder, DAYS_IN_ORDER);
const noPrices = (plan: { kind: string; prices?: unknown; discount?: unknown }) =>
  plan.kind === 'paid' || (!plan.prices && !plan.discount);

/** API-205 `PlanCreate`. The database makes the code (RULE-163). */
export const planCreateSchema = z
  .strictObject({
    nameEn: planName,
    nameAr: planName,
    kind: z.enum(['trial', 'paid']),
    accountType: z.enum(['individual', 'organization']),
    trialDays: trialDays.optional(),
    isDefaultTrial: z.boolean().default(false),
    limits: planLimitsSchema,
    agents: planAgentsSchema,
    /** RULE-154; without it on for a paid plan. */
    filesAndCalendars: z.boolean().optional(),
    mail: z.boolean().optional(),
    prices: planPricesSchema.optional(),
    discount: planDiscountSchema.optional(),
  })
  .refine(noPrices, { path: ['prices'], message: 'only a paid plan has prices (RULE-159)' })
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
    filesAndCalendars: z.boolean().optional(),
    mail: z.boolean().optional(),
    prices: planPricesSchema.optional(),
    /** Null ends the discount. */
    discount: planDiscountSchema.nullable().optional(),
    archived: z.boolean().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: 'nothing to change' });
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
  ...agreedPrice,
  /** RULE-169: `free` until `endsAt`, `lifetime` without it, both without a price; the database checks it and who gives it. */
  period: z.enum([...BILLING_PERIODS, 'free', 'lifetime']).optional(),
  reason,
});
export type SubscriptionChange = z.output<typeof subscriptionChangeSchema>;

/** API-248 `AccountDiscountChange` and the body of its DELETE. */
export const accountDiscountSchema = z
  .strictObject({ ...discountFields, reason })
  .refine(inOrder, DAYS_IN_ORDER);
export type AccountDiscountChange = z.output<typeof accountDiscountSchema>;
export const reasonOnlySchema = z.strictObject({ reason });

/** API-208 `AddOnGrant` (RULE-135). Without `placeId` it is for the whole account. */
export const ADD_ON_MAX = { searches: 100_000, tasks: 1000 } as const;
/** SEC-079: more than this in one add-on only by the platform owner. */
export const ADD_ON_SUB_ADMIN_MAX = { searches: 1000, tasks: 50 } as const;
export const addOnGrantSchema = z
  .strictObject({
    kind: z.enum(['searches', 'tasks']),
    quantity: z.int().min(1).max(ADD_ON_MAX.searches),
    price: z.strictObject({
      amountMinor: z.int().min(0).max(1_000_000_000),
      currency: z.literal(PLATFORM_CURRENCY),
    }),
    placeId: z.uuid().nullable().optional(),
    reason,
  })
  .refine((v) => v.quantity <= ADD_ON_MAX[v.kind], { path: ['quantity'] });
export type AddOnGrant = z.output<typeof addOnGrantSchema>;

/** API-178 query. */
export const loginQuerySchema = z.object({ email: z.string().trim().min(3).max(320) });
export const loginUserIdSchema = z.uuid();
/** API-179 `LoginStateChange`. */
export const loginStateChangeSchema = z.strictObject({ state: z.enum(['active', 'deactivated']), reason });
export type LoginStateChange = z.output<typeof loginStateChangeSchema>;

/** API-174 `KnowledgeAccessRequest`. */
export const knowledgeAccessSchema = z.strictObject({ accountId: z.uuid(), reason });
/** API-175 query. */
export const knowledgeListQuerySchema = z.object({ grantId: z.uuid(), cursor, page, limit });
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
  page,
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type ErrorLogQuery = z.output<typeof errorLogQuerySchema>;

/** API-209 query: a UTC month by its first day; accounts that used at least this share of their searches. */
export const searchUsageQuerySchema = z.object({
  month: z.iso.date().regex(/-01$/u, 'The first day of a month.').optional(),
  atLeastPercent: z.coerce.number().int().min(0).max(100).optional(),
  cursor,
  page,
  limit,
});
export type SearchUsageQuery = z.output<typeof searchUsageQuerySchema>;

/** API-171 query: whole days; without them the last 30 days. */
export const agentUsageQuerySchema = z
  .object({ from: z.iso.date().optional(), to: z.iso.date().optional(), cursor, page, limit })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['to'],
    message: 'The end is before the start.',
  });
export type AgentUsageQuery = z.output<typeof agentUsageQuerySchema>;
