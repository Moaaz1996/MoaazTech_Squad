import { describe, expect, it } from 'vitest';

import {
  BAR_MAX,
  barPath,
  daysInMonth,
  decimalsOf,
  fillMonth,
  formatUsd,
  layoutChart,
  niceTicks,
  summarise,
} from './usage-chart';

const perDay = [
  { date: '2026-11-02', tokensIn: 100, tokensOut: 20, spentMicrosUsd: 300_000 },
  { date: '2026-11-12', tokensIn: 1_000, tokensOut: 200, spentMicrosUsd: 900_000 },
  { date: '2026-11-13', tokensIn: 50, tokensOut: 0, spentMicrosUsd: 0 }, // no price: US$0, tokens counted
];

describe('US-070 FR-106 daily spending chart numbers (design-system.md §8.5)', () => {
  it('US-070 TC-272 one entry per day of the month, zero days included, in calendar order', () => {
    expect(daysInMonth('2026-11')).toBe(30);
    expect(daysInMonth('2026-12')).toBe(31);
    expect(daysInMonth('2028-02')).toBe(29);
    expect(daysInMonth('2026-02')).toBe(28);
    const cost = fillMonth('2026-11', perDay, 'cost');
    expect(cost).toHaveLength(30);
    expect(cost.map((d) => d.day)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(cost[0]).toEqual({ date: '2026-11-01', day: 1, value: 0, used: false });
    expect(cost[1]).toEqual({ date: '2026-11-02', day: 2, value: 300_000, used: true });
    expect(cost[12]).toEqual({ date: '2026-11-13', day: 13, value: 0, used: true });
    const tokens = fillMonth('2026-11', perDay, 'tokens');
    expect(tokens[11]!.value).toBe(1_200);
    expect(tokens[12]!.value).toBe(50);
  });

  it('US-070 TC-272 the summary: total, highest day, average per day used; an empty month has no highest day', () => {
    const cost = summarise(fillMonth('2026-11', perDay, 'cost'));
    expect(cost).toEqual({
      total: 1_200_000,
      highest: { date: '2026-11-12', value: 900_000 },
      daysUsed: 2,
      averagePerDayUsed: 600_000,
    });
    const tokens = summarise(fillMonth('2026-11', perDay, 'tokens'));
    expect(tokens.daysUsed).toBe(3);
    expect(tokens.total).toBe(1_370);
    const empty = summarise(fillMonth('2026-11', [], 'cost'));
    expect(empty).toEqual({ total: 0, highest: null, daysUsed: 0, averagePerDayUsed: 0 });
    // Two equal highest days: the first one is named.
    const tie = summarise(
      fillMonth(
        '2026-11',
        [
          { date: '2026-11-03', tokensIn: 0, tokensOut: 0, spentMicrosUsd: 5 },
          { date: '2026-11-09', tokensIn: 0, tokensOut: 0, spentMicrosUsd: 5 },
        ],
        'cost',
      ),
    );
    expect(tie.highest?.date).toBe('2026-11-03');
  });

  it('US-070 TC-272 the Y scale has 3 or 4 rounded steps from 0 and reaches the highest day', () => {
    expect(niceTicks(900_000, 100)).toEqual([0, 250_000, 500_000, 750_000, 1_000_000]);
    expect(niceTicks(12_345, 1)).toEqual([0, 5_000, 10_000, 15_000]);
    expect(niceTicks(3, 1)).toEqual([0, 1, 2, 3]);
    expect(niceTicks(1, 1)).toEqual([0, 1]);
    expect(niceTicks(0, 1)).toEqual([0, 1]);
    for (const max of [7, 42, 99, 101, 1_234, 98_765, 4_200_000, 17]) {
      const ticks = niceTicks(max, 1);
      expect(ticks[0]).toBe(0);
      expect(ticks[ticks.length - 1]!).toBeGreaterThanOrEqual(max);
      expect(ticks.length - 1).toBeGreaterThanOrEqual(2);
      expect(ticks.length - 1).toBeLessThanOrEqual(4);
    }
    expect(decimalsOf(0.25)).toBe(2);
    expect(decimalsOf(0.0025)).toBe(4);
    expect(decimalsOf(5)).toBe(0);
    expect(decimalsOf(1 / 3)).toBe(6);
    expect(formatUsd(900_000)).toBe('US$0.90');
    expect(formatUsd(1_200)).toBe('US$0.0012');
    expect(formatUsd(0)).toBe('US$0.00');
    expect(formatUsd(250_000, 3)).toBe('US$0.250');
  });

  it('US-070 TC-272 bars: ≤ 24 px with a 2 px gap, zero days flat, small days still visible; days run in reading direction', () => {
    const days = fillMonth('2026-11', perDay, 'cost');
    const ticks = niceTicks(900_000, 100);
    const ltr = layoutChart(days, ticks, { width: 900, plotHeight: 170, axisWidth: 60, rtl: false });
    expect(ltr.bars).toHaveLength(30);
    for (const bar of ltr.bars) {
      expect(bar.width).toBeLessThanOrEqual(BAR_MAX);
      expect(bar.slotWidth - bar.width).toBeGreaterThanOrEqual(2); // the hit target is wider than the bar
    }
    expect(ltr.bars[0]!.height).toBe(0);
    expect(ltr.bars[0]!.y).toBe(ltr.plot.baseline);
    expect(ltr.bars[11]!.height).toBeCloseTo(170 * 0.9);
    expect(ltr.bars[0]!.x).toBeLessThan(ltr.bars[29]!.x); // day 1 on the left
    expect(ltr.plot.x0).toBe(60);
    expect(ltr.labelledDays).toEqual([1, 5, 10, 15, 20, 25, 30]);
    expect(ltr.ticks.map((t) => t.y)).toEqual([178, 135.5, 93, 50.5, 8]);

    const rtl = layoutChart(days, ticks, { width: 900, plotHeight: 170, axisWidth: 60, rtl: true });
    expect(rtl.bars[0]!.x).toBeGreaterThan(rtl.bars[29]!.x); // day 1 on the right in Arabic
    expect(rtl.plot.x1).toBe(840);
    expect(rtl.bars[0]!.x + rtl.bars[0]!.width).toBeLessThanOrEqual(840);

    // A phone: 31 days in about 320 px still fit, bars at least 2 px.
    const phone = layoutChart(fillMonth('2026-12', [], 'cost'), [0, 1], {
      width: 320,
      plotHeight: 140,
      axisWidth: 48,
      rtl: false,
    });
    expect(phone.bars).toHaveLength(31);
    expect(phone.bars[30]!.x + phone.bars[30]!.width).toBeLessThanOrEqual(320);
    expect(phone.bars.every((b) => b.width >= 2)).toBe(true);
    // A tiny non-zero day is drawn at least 2 px high.
    const tiny = layoutChart(
      fillMonth('2026-11', [{ date: '2026-11-05', tokensIn: 0, tokensOut: 0, spentMicrosUsd: 1 }], 'cost'),
      [0, 1_000_000],
      { width: 600, plotHeight: 140, axisWidth: 48, rtl: false },
    );
    expect(tiny.bars[4]!.height).toBe(2);
  });

  it('US-070 the bar path has a rounded data end and a square foot on the baseline', () => {
    expect(barPath({ x: 10, y: 20, width: 12, height: 80 })).toBe(
      'M10,100 V24 Q10,20 14,20 H18 Q22,20 22,24 V100 Z',
    );
    // A short bar: the radius never exceeds its height or half its width.
    expect(barPath({ x: 0, y: 98, width: 3, height: 2 })).toBe(
      'M0,100 V99.5 Q0,98 1.5,98 H1.5 Q3,98 3,99.5 V100 Z',
    );
  });
});
