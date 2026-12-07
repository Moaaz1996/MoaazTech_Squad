'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState } from 'react';

import { intlLocaleOf, isLocale } from '@/lib/i18n/config';
import {
  barPath,
  decimalsOf,
  fillMonth,
  formatUsd,
  layoutChart,
  niceTicks,
  summarise,
  type ChartMeasure,
  type DayUsage,
} from '@/lib/usage-chart';

import { SegmentedControl } from './ui/segmented-control';

/** Width used before the chart has measured its box (and on the server); the SVG scales to fit until then. */
const DEFAULT_WIDTH = 640;

/**
 * CR-012 (FR-106, US-070, D-12, NFR-009, design-system.md §8.5): the daily spending chart of the Usage page.
 *
 * Our own inline SVG (no chart library, no outside request, CSP unchanged); colours are design tokens through classes
 * (`fill-accent` bars, `stroke-line` grid, `fill-mute` labels), so both themes work. One bar per day of the selected
 * month, zero days as a 1 px mark on the baseline; days run in reading direction (right to left in Arabic, text not
 * mirrored); Western digits (RULE-057). The SVG is an image named by the visible summary sentence; the per-day table
 * under it is the full text equivalent and the keyboard path, so bars are not focusable. Hovering (or touching) a
 * day shows its value in a tooltip; the hover target is the whole day column, wider and taller than the bar.
 * Bars grow in 300 ms with `transform` (none under reduced motion). The chart fits its card at any width.
 */
export function UsageDailyChart({
  month,
  perDay,
  isCurrentMonth,
}: {
  /** `YYYY-MM` */
  month: string;
  perDay: readonly DayUsage[];
  isCurrentMonth: boolean;
}) {
  const t = useTranslations('usage');
  const locale = useLocale();
  const rtl = locale === 'ar';
  const intl = intlLocaleOf(isLocale(locale) ? locale : 'en');
  const summaryId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  const [measure, setMeasure] = useState<ChartMeasure>('cost');
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry?.contentRect.width ?? 0);
      if (next > 0) setWidth(next);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const numbers = useMemo(() => new Intl.NumberFormat(intl, { maximumFractionDigits: 0 }), [intl]);
  const compact = useMemo(
    () => new Intl.NumberFormat(intl, { notation: 'compact', maximumFractionDigits: 1 }),
    [intl],
  );
  const dayFormat = useMemo(
    () => new Intl.DateTimeFormat(intl, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    [intl],
  );
  const monthFormat = useMemo(
    () => new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    [intl],
  );

  const days = useMemo(() => fillMonth(month, perDay, measure), [month, perDay, measure]);
  const stats = useMemo(() => summarise(days), [days]);
  const max = days.reduce((m, d) => Math.max(m, d.value), 0);
  // Cost: steps of at least US$0.0001; tokens: whole tokens. An empty month shows 0 to US$1 or 0 to 10 tokens.
  const ticks = measure === 'cost' ? niceTicks(max || 1_000_000, 100) : niceTicks(max || 10, 1);
  const step = ticks[1] ?? 1;
  const tickLabel = (value: number) =>
    measure === 'cost'
      ? formatUsd(value, Math.max(2, decimalsOf(step / 1_000_000)))
      : value >= 10_000
        ? compact.format(value)
        : numbers.format(value);
  const valueText = (value: number) =>
    measure === 'cost' ? formatUsd(value) : t('chartTokensValue', { value: numbers.format(value) });
  const dateText = (date: string) => {
    const [y, m, d] = date.split('-').map(Number) as [number, number, number];
    return dayFormat.format(new Date(Date.UTC(y, m - 1, d)));
  };
  const [year, mon] = month.split('-').map(Number) as [number, number];
  const period = isCurrentMonth
    ? t('chartThisMonth')
    : monthFormat.format(new Date(Date.UTC(year, mon - 1, 1)));

  const summary = stats.highest
    ? t(measure === 'cost' ? 'chartSummaryCost' : 'chartSummaryTokens', {
        period,
        total: measure === 'cost' ? formatUsd(stats.total) : numbers.format(stats.total),
        day: dateText(stats.highest.date),
        highest: measure === 'cost' ? formatUsd(stats.highest.value) : numbers.format(stats.highest.value),
        average:
          measure === 'cost'
            ? formatUsd(Math.round(stats.averagePerDayUsed))
            : numbers.format(Math.round(stats.averagePerDayUsed)),
      })
    : t(measure === 'cost' ? 'chartSummaryEmptyCost' : 'chartSummaryEmptyTokens', { period });

  const axisWidth = Math.max(28, Math.max(...ticks.map((v) => tickLabel(v).length)) * 6.6 + 10);
  const layout = layoutChart(days, ticks, {
    width,
    plotHeight: width < 480 ? 140 : 170,
    axisWidth,
    rtl,
  });
  const { plot } = layout;
  const hovered = hover === null ? null : (layout.bars[hover] ?? null);
  const line = (y: number) => Math.round(y) + 0.5;
  // The tooltip sits above the bar; when a tall bar leaves no room there, beside it (never over the bar).
  const TIP_HEIGHT = 52;
  const tip = !hovered
    ? { left: 0, top: 0, side: 'above' as const }
    : hovered.y - TIP_HEIGHT - 4 >= 0
      ? {
          left: Math.min(Math.max(hovered.centre, 56), layout.width - 56),
          top: hovered.y - TIP_HEIGHT - 4,
          side: 'above' as const,
        }
      : hovered.centre < layout.width / 2
        ? { left: hovered.x + hovered.width + 6, top: plot.top, side: 'after' as const }
        : { left: hovered.x - 6, top: plot.top, side: 'before' as const };

  return (
    <div data-testid="usage-chart" data-measure={measure}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id={summaryId} className="min-w-0 flex-1 text-sm text-ink" data-testid="usage-chart-summary">
          {summary}
        </p>
        <SegmentedControl
          name="usage-chart-measure"
          label={t('chartMeasure')}
          size="sm"
          options={[
            { value: 'cost', label: t('chartCost') },
            { value: 'tokens', label: t('chartTokens') },
          ]}
          value={measure}
          onChange={(value) => {
            setHover(null);
            setMeasure(value);
          }}
        />
      </div>
      <div ref={box} className="relative mt-4 w-full min-w-0">
        <svg
          role="img"
          aria-labelledby={summaryId}
          data-testid="usage-chart-svg"
          width="100%"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          direction={rtl ? 'rtl' : 'ltr'}
          className="block h-auto w-full max-w-full overflow-visible"
          onPointerLeave={() => setHover(null)}
        >
          {layout.ticks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={plot.x0}
                x2={plot.x1}
                y1={line(tick.y)}
                y2={line(tick.y)}
                strokeWidth={1}
                shapeRendering="crispEdges"
                className="stroke-line"
              />
              <text
                x={rtl ? layout.width - 2 : axisWidth - 6}
                y={tick.y}
                dy="0.35em"
                textAnchor={rtl ? 'start' : 'end'}
                className="fill-mute text-[11px] tabular-nums"
              >
                {tickLabel(tick.value)}
              </text>
            </g>
          ))}
          {layout.bars.map((bar, i) => (
            <g key={bar.date} data-testid="usage-chart-day" data-date={bar.date} data-value={bar.value}>
              {bar.height > 0 ? (
                <path
                  d={barPath(bar)}
                  data-testid="usage-chart-bar"
                  className={`animate-bar-grow fill-accent transition-opacity duration-150 [transform-box:fill-box] [transform-origin:bottom] ${
                    hover === i ? 'opacity-75' : ''
                  }`}
                />
              ) : (
                <rect
                  x={bar.x}
                  y={plot.baseline - 1}
                  width={bar.width}
                  height={1}
                  data-testid="usage-chart-zero"
                  className="fill-mute"
                />
              )}
              {layout.labelledDays.includes(bar.day) ? (
                <text
                  x={bar.centre}
                  y={plot.baseline + 15}
                  textAnchor="middle"
                  className="fill-mute text-[11px] tabular-nums"
                >
                  {bar.day}
                </text>
              ) : null}
              <rect
                x={bar.slotX}
                y={plot.top}
                width={bar.slotWidth}
                height={layout.height - plot.top}
                className="fill-transparent"
                data-testid="usage-chart-hit"
                onPointerEnter={() => setHover(i)}
                onPointerMove={() => setHover(i)}
                onPointerDown={() => setHover(i)}
              />
            </g>
          ))}
        </svg>
        {hovered ? (
          <div
            aria-hidden="true"
            data-testid="usage-chart-tooltip"
            className={`pointer-events-none absolute z-10 rounded-chip border border-line bg-surface px-2.5 py-1.5 text-xs whitespace-nowrap shadow-pop ${
              tip.side === 'above' ? '-translate-x-1/2' : tip.side === 'before' ? '-translate-x-full' : ''
            }`}
            style={{ left: tip.left, top: tip.top }}
          >
            <span className="block font-semibold text-ink tabular-nums">{valueText(hovered.value)}</span>
            <span className="block text-mute">{dateText(hovered.date)}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
