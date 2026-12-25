import { z } from 'zod';

import { liveAddOns } from '@/lib/add-ons';
import type { Db } from '@/lib/db/types';
import { toNumber } from '@/lib/db/types';
import { AppError } from '@/lib/errors';
import { addOnRest, type LiveAddOn } from '@/lib/places';
import type { Clock } from '@/lib/time/clock';
import { addLocalDays, isoDate, localMonthBounds, localParts } from '@/lib/time/local';

import * as repo from './repo';
import { usageMonth } from './service';

/**
 * Usage dashboard and cost meter (US-049, US-006; FR-052, FR-056; API-024, API-025). Counts only, never content
 * (NFR-008). The month is the owner's local month (TD-019). Costs are estimates from the owner's price table
 * (blank until entered) in integer USD micro-units.
 */
export const usageQuerySchema = z.strictObject({
  month: z
    .string()
    .regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  // CR-012 (FR-105, D-10): narrow `perDay` (the per-day table and the daily chart) to one agent and / or model.
  agentId: z.uuid().optional(),
  modelId: z.string().min(1).max(200).optional(),
});

/** CR-012 (FR-105, D-10): the per-day filters of API-024; every other figure stays the month total. */
export interface PerDayFilters {
  agentId?: string;
  modelId?: string;
}

const MAX_MICROS = 1_000_000_000_000; // US$1,000,000 per million tokens: far above any real price

export const modelPriceTableSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        connectionId: z.uuid().optional(),
        modelId: z.string().trim().min(1).max(200),
        inputMicrosUsdPerMTok: z.number().int().min(0).max(MAX_MICROS),
        outputMicrosUsdPerMTok: z.number().int().min(0).max(MAX_MICROS),
        // TD-033 (DEV-91): speech models are priced per audio minute.
        microsUsdPerAudioMinute: z.number().int().min(0).max(MAX_MICROS).optional(),
      }),
    )
    .max(200),
});
export type ModelPriceTable = z.infer<typeof modelPriceTableSchema>;

export interface Budget {
  unit: 'usd' | 'tokens';
  amountMicrosUsd: number | null;
  tokens: number | null;
  hardStop: boolean;
}

/** API-210 response (openapi.yaml AccountSearchUsage), without the definition text. */
export interface SearchUsage {
  periodStart: string;
  resetsAt: string;
  platformUsed: number;
  platformLimit: number;
  addOnSearchesRemaining: number;
  /** The live search add-ons of the whole account (RULE-135). */
  addOns: Omit<LiveAddOn, 'placeId'>[];
  providerUsed: number;
  limitReachedAt: string | null;
}

/** API-024 response (openapi.yaml UsageSummary). */
export interface UsageSummary {
  month: string;
  budget: Budget | null;
  spentMicrosUsd: number;
  percentOfBudget: number | null;
  tokensIn: number;
  tokensOut: number;
  perAgent: {
    agentId: string;
    messages: number;
    ratingsGood: number;
    ratingsCorrected: number;
    spentMicrosUsd: number;
  }[];
  daysUsedPerWeek: { weekStart: string; days: number }[];
  kbItemsPromoted: number;
  searchCallsUsed: number;
  /** Speech-to-text audio of the month (the page shows it in minutes; CR-005 §6.1 point 1, DEV-90). */
  audioSeconds: number;
  perModel: ({ modelId: string } & Breakdown)[];
  /** Local dates (owner's zone) with metered AI use. */
  perDay: ({ date: string } & Breakdown)[];
}

interface Breakdown {
  tokensIn: number;
  tokensOut: number;
  audioSeconds: number;
  spentMicrosUsd: number;
}

/** The dashboard page: the API-024 summary plus agent names and the hard-stop state. */
export interface UsageDashboard extends UsageSummary {
  timeZone: string;
  /** The month shown is the owner's current local month (the chart summary says "This month"). */
  isCurrentMonth: boolean;
  hardStopActive: boolean;
  agents: ({ agentId: string; nameEn: string; nameAr: string; messages: number } & Breakdown & {
      ratingsGood: number;
      ratingsCorrected: number;
    })[];
}

export interface PriceItem {
  connectionId?: string;
  modelId: string;
  inputMicrosUsdPerMTok: number;
  outputMicrosUsdPerMTok: number;
  microsUsdPerAudioMinute?: number;
}

/** Sunday of the local week of a local date (the working week in Saudi Arabia starts on Sunday). */
function weekStartOf(date: { year: number; month: number; day: number }): string {
  const weekday = new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
  return isoDate(addLocalDays(date, -weekday));
}

export class UsageService {
  constructor(private readonly deps: { db: Db; clock: Clock }) {}

  /** API-210 (RULE-131; months are UTC): `403` for a member, whose own part is on the Members page. */
  async searches(): Promise<SearchUsage> {
    const [row, addOns, providerUsed] = await Promise.all([
      repo.searchUsage(this.deps.db, this.deps.clock.now()),
      liveAddOns(this.deps.db),
      repo.providerSearches(this.deps.db, this.deps.clock.now()),
    ]);
    if (!row) throw new AppError('FORBIDDEN');
    const [year = 0, month = 0] = row.period_start.split('-').map(Number);
    return {
      periodStart: row.period_start,
      resetsAt: new Date(Date.UTC(year, month, 1)).toISOString(),
      platformUsed: row.platform_used,
      platformLimit: row.platform_limit,
      addOnSearchesRemaining: addOnRest(addOns, null).platformSearches,
      addOns: addOns
        .filter((a) => a.placeId === null && a.kind === 'searches')
        .map(({ id, kind, quantity, remaining, expiresAt }) => ({
          id,
          kind,
          quantity,
          remaining,
          expiresAt,
        })),
      providerUsed,
      limitReachedAt: row.limit_reached_at ? new Date(row.limit_reached_at).toISOString() : null,
    };
  }

  private async budget(accountId: string): Promise<Budget | null> {
    const row = await repo.budget(this.deps.db, accountId);
    if (!row?.budget_unit || row.budget_amount === null || row.budget_amount === undefined) return null;
    const amount = toNumber(row.budget_amount);
    return {
      unit: row.budget_unit,
      amountMicrosUsd: row.budget_unit === 'usd' ? amount : null,
      tokens: row.budget_unit === 'tokens' ? amount : null,
      hardStop: row.budget_hard_stop,
    };
  }

  /**
   * API-024 (TC-155). CR-012 (TC-271): `agentId` must be an agent of the account (else `400 VALIDATION_FAILED`);
   * a model without use in the month gives an empty `perDay`.
   */
  async summary(accountId: string, month?: string, filters: PerDayFilters = {}): Promise<UsageSummary> {
    if (
      filters.agentId !== undefined &&
      !(await repo.agentExists(this.deps.db, accountId, filters.agentId))
    ) {
      throw new AppError('VALIDATION_FAILED', {
        fieldErrors: [{ field: 'agentId', message: 'Unknown agent.' }],
      });
    }
    const d = await this.dashboard(accountId, month, filters);
    return {
      month: d.month,
      budget: d.budget,
      spentMicrosUsd: d.spentMicrosUsd,
      percentOfBudget: d.percentOfBudget,
      tokensIn: d.tokensIn,
      tokensOut: d.tokensOut,
      perAgent: d.perAgent,
      daysUsedPerWeek: d.daysUsedPerWeek,
      kbItemsPromoted: d.kbItemsPromoted,
      searchCallsUsed: d.searchCallsUsed,
      audioSeconds: d.audioSeconds,
      perModel: d.perModel,
      perDay: d.perDay,
    };
  }

  /**
   * The Usage page. CR-012 (D-10): `filters` narrow `perDay` only (an agent of another account matches no row, so
   * the page needs no extra check); the per-agent and per-model tables stay month totals.
   */
  async dashboard(
    accountId: string,
    requested?: string,
    filters: PerDayFilters = {},
  ): Promise<UsageDashboard> {
    const { db, clock } = this.deps;
    const zone = await repo.timeZone(db, accountId);
    const now = clock.now();
    const month = requested ?? usageMonth(now, zone).slice(0, 7);
    const monthDate = `${month}-01`;
    const { start, end } = localMonthBounds(month, zone);
    const [budget, totals, byAgent, byModel, times, activity, ownerTimes, promoted, lookups, names] =
      await Promise.all([
        this.budget(accountId),
        repo.monthTotals(db, accountId, monthDate),
        repo.totalsByAgent(db, accountId, monthDate),
        repo.totalsByModel(db, accountId, monthDate),
        repo.totalsByLocalDay(db, accountId, monthDate, zone, filters),
        repo.agentActivity(db, accountId, start, end),
        repo.ownerMessageTimes(db, accountId, start, end),
        repo.promoted(db, accountId, start, end),
        repo.searchLookups(db, accountId, monthDate),
        repo.agentNames(db, accountId),
      ]);

    const used = budget?.unit === 'tokens' ? totals.tokensIn + totals.tokensOut : totals.micros;
    const amount = budget ? ((budget.unit === 'usd' ? budget.amountMicrosUsd : budget.tokens) ?? 0) : 0;
    const percentOfBudget = budget && amount > 0 ? Math.round((used / amount) * 1000) / 10 : null;

    // Agents with replies or cost this month, in the agent list's order.
    const activityBy = new Map(activity.map((a) => [a.agentId, a]));
    const costBy = new Map(byAgent.map((a) => [a.agentId, a]));
    const agents = names
      .filter((n) => activityBy.has(n.id) || costBy.has(n.id))
      .map((n) => {
        const a = activityBy.get(n.id);
        const c = costBy.get(n.id);
        return {
          agentId: n.id,
          nameEn: n.name_en,
          nameAr: n.name_ar,
          messages: a?.messages ?? 0,
          ratingsGood: a?.good ?? 0,
          ratingsCorrected: a?.corrected ?? 0,
          tokensIn: c?.tokensIn ?? 0,
          tokensOut: c?.tokensOut ?? 0,
          audioSeconds: c?.audioSeconds ?? 0,
          spentMicrosUsd: c?.micros ?? 0,
        };
      });

    // FR-052 "days used per week": local dates with at least one owner message, grouped by Sunday weeks.
    const days = new Set(ownerTimes.map((t) => isoDate(localParts(t, zone))));
    const weeks = new Map<string, number>();
    const [year, mon] = month.split('-').map(Number) as [number, number];
    for (let date = { year, month: mon, day: 1 }; date.month === mon; date = addLocalDays(date, 1)) {
      const week = weekStartOf(date);
      weeks.set(week, (weeks.get(week) ?? 0) + (days.has(isoDate(date)) ? 1 : 0));
    }

    // A row is in the month by its stored usage month (the owner's zone when it was metered); if the zone
    // changed since, its local date can fall just outside the month and is counted on the nearest day (DEF-003).
    const firstDay = `${month}-01`;
    const lastDay = isoDate(addLocalDays({ year, month: mon + 1, day: 1 }, -1));
    const perDay = new Map<string, Breakdown>();
    for (const row of times) {
      const date = row.date < firstDay ? firstDay : row.date > lastDay ? lastDay : row.date;
      const day = perDay.get(date) ?? { tokensIn: 0, tokensOut: 0, audioSeconds: 0, spentMicrosUsd: 0 };
      day.tokensIn += row.tokensIn;
      day.tokensOut += row.tokensOut;
      day.audioSeconds += row.audioSeconds;
      day.spentMicrosUsd += row.micros;
      perDay.set(date, day);
    }

    const state = budget && amount > 0 ? { hardStop: budget.hardStop, reached: used >= amount } : null;
    return {
      month,
      timeZone: zone,
      isCurrentMonth: month === usageMonth(now, zone).slice(0, 7),
      budget,
      spentMicrosUsd: totals.micros,
      percentOfBudget,
      tokensIn: totals.tokensIn,
      tokensOut: totals.tokensOut,
      audioSeconds: totals.audioSeconds,
      hardStopActive: Boolean(
        state?.hardStop && state.reached && month === usageMonth(now, zone).slice(0, 7),
      ),
      perAgent: agents.map((a) => ({
        agentId: a.agentId,
        messages: a.messages,
        ratingsGood: a.ratingsGood,
        ratingsCorrected: a.ratingsCorrected,
        spentMicrosUsd: a.spentMicrosUsd,
      })),
      agents,
      perModel: byModel.map((m) => ({
        modelId: m.modelId,
        tokensIn: m.tokensIn,
        tokensOut: m.tokensOut,
        audioSeconds: m.audioSeconds,
        spentMicrosUsd: m.micros,
      })),
      perDay: [...perDay.entries()].map(([date, b]) => ({ date, ...b })),
      daysUsedPerWeek: [...weeks.entries()].map(([weekStart, n]) => ({ weekStart, days: n })),
      kbItemsPromoted: promoted,
      searchCallsUsed: lookups,
    };
  }

  /** The owner's price table (the dashboard page; API-025 answers with it after saving). */
  async prices(accountId: string): Promise<{ items: PriceItem[] }> {
    const rows = await repo.prices(this.deps.db, accountId);
    return {
      items: rows.map((r) => ({
        ...(r.connection_id ? { connectionId: r.connection_id } : {}),
        modelId: r.model_id,
        inputMicrosUsdPerMTok: toNumber(r.input_micros_per_mtok),
        outputMicrosUsdPerMTok: toNumber(r.output_micros_per_mtok),
        ...(r.micros_per_audio_minute === null || r.micros_per_audio_minute === undefined
          ? {}
          : { microsUsdPerAudioMinute: toNumber(r.micros_per_audio_minute) }),
      })),
    };
  }

  /**
   * API-025: replaces the whole table. A connection that is not the owner's, or the same model listed twice
   * for the same connection, is a validation error; nothing changes. Only future calls use the new prices.
   */
  async replacePrices(accountId: string, table: ModelPriceTable): Promise<{ items: PriceItem[] }> {
    const { db, clock } = this.deps;
    const own = new Set(await repo.connectionIds(db, accountId));
    const seen = new Set<string>();
    const fieldErrors: { field: string; message: string }[] = [];
    table.items.forEach((item, i) => {
      if (item.connectionId && !own.has(item.connectionId)) {
        fieldErrors.push({ field: `items[${i}].connectionId`, message: 'Unknown connection.' });
      }
      const key = `${item.connectionId ?? '*'}|${item.modelId}`;
      if (seen.has(key)) fieldErrors.push({ field: `items[${i}].modelId`, message: 'Listed twice.' });
      seen.add(key);
    });
    if (fieldErrors.length > 0) throw new AppError('VALIDATION_FAILED', { fieldErrors });
    await db.transaction((tx) =>
      repo.replacePrices(
        tx,
        accountId,
        table.items.map((item) => ({
          connectionId: item.connectionId ?? null,
          modelId: item.modelId,
          input: item.inputMicrosUsdPerMTok,
          output: item.outputMicrosUsdPerMTok,
          audioMinute: item.microsUsdPerAudioMinute ?? null,
        })),
        clock.now(),
      ),
    );
    return this.prices(accountId);
  }
}
