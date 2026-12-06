import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * CR-011 design tokens (design-system.md §2, ADR-020) as written in globals.css: the values of the approved
 * design, both dark blocks identical (explicit Dark and Auto on a dark device), and the text/background pairs at
 * WCAG AA contrast in both themes (NFR-009, TC-245; the e2e axe check covers the rendered screens).
 */
const css = readFileSync(path.join(import.meta.dirname, 'globals.css'), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} block`).toBeGreaterThanOrEqual(0);
  const body = css.slice(start + selector.length + 2, css.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim().replace(/\s+/g, ' ')]),
  );
}

const light = block(':root');
const dark = block(":root[data-theme='dark']");
const auto = block("  :root[data-theme='auto']");

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('design tokens (CR-011, design-system.md §2)', () => {
  it('NFR-022 the light and dark surface, text and accent values are the approved ones', () => {
    expect(light).toMatchObject({
      '--bg': '#f6f6fb',
      '--surface': '#ffffff',
      '--surface-2': '#f0eff8',
      '--line': '#e4e2f0',
      '--ink': '#16152b',
      '--mute': '#5d5b78',
      '--accent': '#6d4aff',
      '--accent-soft': '#eeeaff',
      '--brand-violet': '#6d4aff',
      '--brand-magenta': '#c04aff',
      '--brand-pink': '#ff5fa2',
    });
    expect(dark).toMatchObject({
      '--bg': '#0b0b1a',
      '--surface': '#131329',
      '--surface-2': '#1a1a35',
      '--line': '#2a2950',
      '--ink': '#ecebff',
      '--mute': '#a5a3c8',
      '--accent': '#8f74ff',
      '--accent-soft': '#25204d',
    });
  });

  it('FR-100 TC-244 Auto on a dark device uses exactly the Dark values', () => {
    expect(auto).toEqual(dark);
  });

  it('NFR-009 TC-245 text on every surface reaches 4.5:1 in both themes; status text on its tint too', () => {
    for (const [name, t] of [
      ['light', light],
      ['dark', { ...light, ...dark }],
    ] as const) {
      const failures: string[] = [];
      for (const text of ['--ink', '--mute', '--accent']) {
        for (const bg of ['--bg', '--surface', '--surface-2']) {
          if (contrast(t[text]!, t[bg]!) < 4.5) failures.push(`${name} ${text} on ${bg}`);
        }
      }
      if (contrast(t['--accent-ink']!, t['--accent-soft']!) < 4.5)
        failures.push(`${name} accent-ink on accent-soft`);
      for (const s of ['--ok', '--warn', '--err', '--info']) {
        if (contrast(t[s]!, t[`${s}-bg`]!) < 4.5) failures.push(`${name} ${s} on its tint`);
        if (contrast(t[s]!, t['--surface']!) < 4.5) failures.push(`${name} ${s} on surface`);
      }
      expect(failures).toEqual([]);
    }
  });

  it('NFR-022 TD-069 no Tailwind palette colour is defined or remapped any more (every screen uses the tokens)', () => {
    // CR-011 build PR 3 removed the DEV-117 dark remap and the solid brand palette of the old buttons.
    expect(css).not.toMatch(/--color-(slate|red|amber|green|blue|brand)-\d+:/);
  });

  it('NFR-009 the solid danger button (surface text on the error colour) reaches 4.5:1 in both themes', () => {
    for (const theme of [light, dark]) {
      expect(contrast(theme['--surface']!, theme['--err']!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('NFR-009 DEV-118 white text on every stop of the strong gradient (primary button, segment) reaches 4.5:1', () => {
    const stops = light['--brand-gradient-strong']!.match(/#[0-9a-f]{6}/g)!;
    expect(stops).toHaveLength(3);
    for (const stop of stops) expect(contrast('#ffffff', stop)).toBeGreaterThanOrEqual(4.5);
  });

  it('NFR-022 TC-246 reduced motion cuts every animation and transition to 0.01 ms', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('animation-duration: 0.01ms !important');
    expect(reduced).toContain('transition-duration: 0.01ms !important');
    expect(reduced).toContain('animation-iteration-count: 1 !important');
  });
});
