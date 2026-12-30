import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { DARK_THEMES, LIGHT_THEMES } from '@/lib/theme';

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

const light = block("[data-theme='light']");
const dark = block("[data-theme='dark']");
const auto = block("  [data-theme='auto']");
/** The status colours and shadows that the dark themes of CR-034 share. */
const darkShared = block("[data-theme='gold']");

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

/** Every theme as the page sees it: the light values, then what the theme sets. */
const themes: Record<string, Record<string, string>> = Object.fromEntries([
  ...LIGHT_THEMES.map((name) => [name, name === 'light' ? light : { ...light, ...ownBlock(name) }]),
  ...DARK_THEMES.map((name) => [
    name,
    name === 'dark' ? { ...light, ...dark } : { ...light, ...darkShared, ...ownBlock(name) },
  ]),
]);
/** The tokens of one theme only; the block that shares its selector with others comes first in the file. */
function ownBlock(name: string): Record<string, string> {
  const at = css.indexOf(`}\n[data-theme='${name}'] {`);
  expect(at, `${name} block`).toBeGreaterThan(0);
  const body = css.slice(at + 2, css.indexOf('}', at + 2));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim().replace(/\s+/g, ' ')]),
  );
}
/** `share` of the first colour on the second, as `color-mix` paints it. */
function mix(top: string, base: string, share: number): string {
  const part = (hex: string, i: number) => parseInt(hex.slice(i, i + 2), 16);
  const colour = [1, 3, 5].map((i) => Math.round(part(top, i) * share + part(base, i) * (1 - share)));
  return `#${colour.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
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

  it('NFR-009 TC-245 text on every surface reaches 4.5:1 in every theme; status text on its tint too', () => {
    expect(Object.keys(themes)).toHaveLength(9);
    for (const [name, t] of Object.entries(themes)) {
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

  it('FR-187 FR-188 TC-564 text stays readable on the glow behind the page and on a card under the pointer', () => {
    for (const [name, t] of Object.entries(themes)) {
      for (const text of ['--ink', '--mute']) {
        const glow = mix(t['--accent']!, t['--bg']!, 0.14);
        const card = mix(t['--accent']!, t['--surface']!, 0.1);
        expect(contrast(t[text]!, glow), `${name} ${text} on the glow`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(t[text]!, card), `${name} ${text} on a lit card`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('NFR-022 TD-069 no Tailwind palette colour is defined or remapped any more (every screen uses the tokens)', () => {
    // CR-011 build PR 3 removed the DEV-117 dark remap and the solid brand palette of the old buttons.
    expect(css).not.toMatch(/--color-(slate|red|amber|green|blue|brand)-\d+:/);
  });

  it('NFR-009 the solid danger button (surface text on the error colour) reaches 4.5:1 in every theme', () => {
    for (const theme of Object.values(themes)) {
      expect(contrast(theme['--surface']!, theme['--err']!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('NFR-009 DEV-118 white text on every stop of the strong gradient (primary button, segment) reaches 4.5:1', () => {
    for (const [name, theme] of Object.entries(themes)) {
      const stops = theme['--brand-gradient-strong']!.match(/#[0-9a-f]{6}/g)!;
      expect(stops).toHaveLength(3);
      for (const stop of stops) expect(contrast('#ffffff', stop), name).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('NFR-022 TC-246 reduced motion cuts every animation and transition to 0.01 ms', () => {
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduced).toContain('animation-duration: 0.01ms !important');
    expect(reduced).toContain('transition-duration: 0.01ms !important');
    expect(reduced).toContain('animation-iteration-count: 1 !important');
  });
});
