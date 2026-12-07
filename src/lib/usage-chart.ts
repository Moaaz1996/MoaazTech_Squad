/**
 * CR-012 (FR-106, D-12, NFR-009, design-system.md §8.5): the numbers behind the daily spending chart of the Usage
 * page. Pure functions, shared by the chart component and its tests: every day of the month (days without use are
 * zero), the Y scale in 3–4 rounded steps, the bar geometry (right-to-left in Arabic) and the summary figures.
 */

export type ChartMeasure = 'cost' | 'tokens';

export interface DayUsage {
  date: string;
  tokensIn: number;
  tokensOut: number;
  spentMicrosUsd: number;
}

export interface ChartDay {
  /** `YYYY-MM-DD` */
  date: string;
  /** Day of the month, 1..31. */
  day: number;
  /** US$ micro-units or tokens, by measure. */
  value: number;
  /** True when the API listed the day (some metered use, even at US$0). */
  used: boolean;
}

/** Number of days of `YYYY-MM`. */
export function daysInMonth(month: string): number {
  const [year, mon] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, mon, 0)).getUTCDate();
}

/** One entry per day of `month`, in calendar order; days missing from `perDay` are zero. */
export function fillMonth(month: string, perDay: readonly DayUsage[], measure: ChartMeasure): ChartDay[] {
  const byDate = new Map(perDay.map((d) => [d.date, d]));
  return Array.from({ length: daysInMonth(month) }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const row = byDate.get(date);
    const value = !row ? 0 : measure === 'cost' ? row.spentMicrosUsd : row.tokensIn + row.tokensOut;
    return { date, day: i + 1, value, used: Boolean(row) };
  });
}

/**
 * Rounded Y steps from 0 to at least `max`: the smallest step of 1, 2, 2.5 or 5 × 10ⁿ that needs at most 4 steps
 * (so 3 or 4 for most data). `minStep` keeps the scale meaningful for tiny or empty data (e.g. one token, one cent).
 */
export function niceTicks(max: number, minStep: number): number[] {
  const target = Math.max(max, minStep);
  let step = minStep;
  for (let magnitude = 10 ** Math.floor(Math.log10(target / 4)); ; magnitude *= 10) {
    const found = [1, 2, 2.5, 5, 10]
      .map((f) => roundTo(f * magnitude))
      .find((s) => s >= minStep && Math.ceil(target / s - 1e-9) <= 4);
    if (found !== undefined) {
      step = found;
      break;
    }
  }
  const count = Math.max(1, Math.ceil(target / step - 1e-9));
  return Array.from({ length: count + 1 }, (_, i) => roundTo(i * step));
}

function roundTo(value: number): number {
  return Number(value.toPrecision(12));
}

/** Digits after the decimal point needed to write `value` exactly (at most 6). */
export function decimalsOf(value: number): number {
  for (let d = 0; d < 6; d++) if (Math.abs(Math.round(value * 10 ** d) - value * 10 ** d) < 1e-6) return d;
  return 6;
}

export interface ChartSummary {
  total: number;
  /** The first day with the highest value, or null when every day is zero. */
  highest: { date: string; value: number } | null;
  /** Days with a value above zero. */
  daysUsed: number;
  /** Total divided by the days used (0 when none). */
  averagePerDayUsed: number;
}

export function summarise(days: readonly ChartDay[]): ChartSummary {
  let total = 0;
  let highest: ChartSummary['highest'] = null;
  let daysUsed = 0;
  for (const d of days) {
    total += d.value;
    if (d.value > 0) daysUsed += 1;
    if (d.value > 0 && (!highest || d.value > highest.value)) highest = { date: d.date, value: d.value };
  }
  return { total, highest, daysUsed, averagePerDayUsed: daysUsed > 0 ? total / daysUsed : 0 };
}

export interface ChartBar {
  date: string;
  day: number;
  value: number;
  /** Left edge and width of the painted bar. */
  x: number;
  width: number;
  /** Top of the painted bar (equals the baseline for a zero day). */
  y: number;
  height: number;
  /** The slot of the day: the hover target, wider than the bar (dataviz: hit target bigger than the mark). */
  slotX: number;
  slotWidth: number;
  /** Centre of the slot, for the day label and the tooltip. */
  centre: number;
}

export interface ChartLayout {
  width: number;
  height: number;
  /** Plot area (between the Y labels and the far edge). */
  plot: { x0: number; x1: number; top: number; baseline: number };
  bars: ChartBar[];
  ticks: { value: number; y: number }[];
  /** Days that get a label under the axis: 1, 5, 10, 15, 20, 25, 30 (design-system.md §8.5 "every 5 days"). */
  labelledDays: number[];
}

export const BAR_MAX = 24;
export const BAR_MIN = 2;
export const BAR_GAP = 2;
/** A non-zero day never draws thinner than this, so it cannot be mistaken for a zero day. */
export const MIN_VISIBLE_HEIGHT = 2;

/**
 * Bar geometry in pixels. Days run in reading direction: left to right in English, right to left in Arabic (the Y
 * labels sit on the start side: left in English, right in Arabic). Bars are at most 24 px, at least 2 px, with a
 * 2 px gap between neighbours; they grow from one baseline.
 */
export function layoutChart(
  days: readonly ChartDay[],
  ticks: readonly number[],
  options: { width: number; plotHeight: number; axisWidth: number; rtl: boolean },
): ChartLayout {
  const top = 8;
  const axisBand = 22;
  const { width, plotHeight, axisWidth, rtl } = options;
  const baseline = top + plotHeight;
  const x0 = rtl ? 4 : axisWidth;
  const x1 = rtl ? width - axisWidth : width - 4;
  const slot = (x1 - x0) / Math.max(1, days.length);
  const barWidth = Math.max(BAR_MIN, Math.min(BAR_MAX, slot - BAR_GAP));
  const max = ticks[ticks.length - 1] || 1;
  const scale = (v: number) => (v / max) * plotHeight;
  const bars = days.map((d, i) => {
    const slotX = rtl ? x1 - (i + 1) * slot : x0 + i * slot;
    const height = d.value > 0 ? Math.max(MIN_VISIBLE_HEIGHT, scale(d.value)) : 0;
    return {
      date: d.date,
      day: d.day,
      value: d.value,
      x: slotX + (slot - barWidth) / 2,
      width: barWidth,
      y: baseline - height,
      height,
      slotX,
      slotWidth: slot,
      centre: slotX + slot / 2,
    };
  });
  return {
    width,
    height: baseline + axisBand,
    plot: { x0, x1, top, baseline },
    bars,
    ticks: ticks.map((value) => ({ value, y: baseline - scale(value) })),
    labelledDays: days.map((d) => d.day).filter((day) => day === 1 || day % 5 === 0),
  };
}

/**
 * SVG path of a bar with a 4 px rounded data end (top) and a square foot on the baseline (dataviz mark spec).
 */
export function barPath(bar: Pick<ChartBar, 'x' | 'y' | 'width' | 'height'>): string {
  const r = Math.min(4, bar.width / 2, bar.height);
  const { x, y, width: w, height: h } = bar;
  const base = y + h;
  const f = (n: number) => Number(n.toFixed(2));
  return [
    `M${f(x)},${f(base)}`,
    `V${f(y + r)}`,
    `Q${f(x)},${f(y)} ${f(x + r)},${f(y)}`,
    `H${f(x + w - r)}`,
    `Q${f(x + w)},${f(y)} ${f(x + w)},${f(y + r)}`,
    `V${f(base)}`,
    'Z',
  ].join(' ');
}

/** US$ amount from micro-units with at least `decimals` digits (4 for amounts under one cent, as on the page). */
export function formatUsd(micros: number, decimals?: number): string {
  const digits = decimals ?? (micros > 0 && micros < 10_000 ? 4 : 2);
  return `US$${(micros / 1_000_000).toFixed(digits)}`;
}
