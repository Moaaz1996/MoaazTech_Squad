import { toNumber } from './db/types';
import { addLocalDays, isoDate } from './time/local';

/** RULE-159 (CR-027): prices are whole US cents for a month or a year. The database computes them (`platform.price_now`). */
export type BillingPeriod = 'month' | 'year';
/** RULE-169 (CR-033): the platform owner also gives a plan free until a day, or for life; both have the price 0. */
export type GivenPeriod = BillingPeriod | 'free' | 'lifetime';

/** API `AgreedPrice`: what a subscription costs for its whole period, kept from the day it was given (EC-315). */
export interface AgreedPrice {
  period: GivenPeriod;
  listPriceMinor: number;
  /** 0: without a discount. */
  discountPercent: number;
  priceMinor: number;
}

export interface AgreedPriceRow {
  billing_period: GivenPeriod | null;
  list_price_minor: unknown;
  discount_percent: number | null;
  price_minor: unknown;
}

export function agreedPriceOf(row: AgreedPriceRow | undefined): AgreedPrice | null {
  if (!row?.billing_period) return null;
  return {
    period: row.billing_period,
    listPriceMinor: toNumber(row.list_price_minor),
    discountPercent: row.discount_percent ?? 0,
    priceMinor: toNumber(row.price_minor),
  };
}

/** How much a year costs less than twelve months; null when it saves nothing. */
export function yearSaving(month: number, year: number): { minor: number; percent: number } | null {
  const minor = month * 12 - year;
  return minor > 0 ? { minor, percent: Math.round((minor / (month * 12)) * 100) } : null;
}

/** The typed dollars as cents; null for an empty field. */
export function centsOf(dollars: string): number | null {
  return dollars.trim() === '' ? null : Math.round(Number(dollars) * 100);
}

/** The last day of a period that starts on `today` (`YYYY-MM-DD`): the day before the same date one month or year later. */
export function lastDayOf(period: BillingPeriod, today: string): string {
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  const months = month - 1 + (period === 'year' ? 12 : 1);
  const daysInMonth = new Date(Date.UTC(year, months + 1, 0)).getUTCDate();
  const next = new Date(Date.UTC(year, months, Math.min(day, daysInMonth)));
  return isoDate(
    addLocalDays({ year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() }, -1),
  );
}
