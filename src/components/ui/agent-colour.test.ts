import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { AGENT_COLOUR_KEYS } from '@/lib/agent-colours';

import { initialOf } from './avatar';
import {
  AGENT_COLOURS,
  agentColour,
  agentColourKey,
  automaticColourKey,
  colourChoiceOf,
} from './agent-colour';

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const css = readFileSync(path.resolve(import.meta.dirname, '../../styles/globals.css'), 'utf8');

describe('NFR-022 agent colours (CR-011 design-system.md §2.4)', () => {
  it('NFR-022 the avatar letter keeps at least 4.5:1 on every agent colour', () => {
    for (const c of AGENT_COLOURS) {
      const letter = c.letter === 'light' ? '#ffffff' : '#16152b';
      expect(contrast(c.hex, letter), c.key).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('NFR-022 every agent colour is a CSS variable with the same value in globals.css', () => {
    for (const c of AGENT_COLOURS) {
      expect(css).toContain(`--agent-${c.key}: ${c.hex};`);
    }
    expect(css).toContain('--color-agent-letter: #16152b;');
  });

  it('NFR-022 built-in agents use the colour of their role, including the product-manager alias', () => {
    expect(agentColourKey({ slug: 'legal', id: 'x' })).toBe('legal');
    expect(agentColourKey({ slug: 'product-manager', id: 'x' })).toBe('project-manager');
    expect(agentColour({ slug: 'coordinator' })).toEqual({
      key: 'coordinator',
      cssVar: 'var(--agent-coordinator)',
      letterClass: 'text-on-brand',
    });
    expect(agentColour({ slug: 'finance' }).letterClass).toBe('text-agent-letter');
  });

  it('NFR-022 a custom agent keeps the same colour for the same id, and ids spread over the list', () => {
    const id = '5b1d3c0e-2f4a-4b8e-9c7d-1a2b3c4d5e6f';
    expect(agentColourKey({ id })).toBe(agentColourKey({ id, slug: null }));
    const keys = new Set(Array.from({ length: 64 }, (_, i) => agentColourKey({ id: `agent-${i}` })));
    expect(keys.size).toBeGreaterThan(4);
    expect(agentColourKey({})).toBe('coordinator');
  });
});

describe('CR-012 the owner chooses an agent colour (FR-103, US-066)', () => {
  it('US-066 TC-255 the 8 palette keys map one to one onto the design colours, in the §2.4 order', () => {
    expect(AGENT_COLOURS.map((c) => c.choice)).toEqual([...AGENT_COLOUR_KEYS]);
    expect(new Set(AGENT_COLOURS.map((c) => c.key)).size).toBe(8);
    expect(colourChoiceOf('finance')).toBe('teal');
    expect(colourChoiceOf('hr')).toBe('lime');
  });

  it('US-066 TC-253 a chosen colour wins over the automatic one; null or unknown keeps automatic', () => {
    expect(agentColourKey({ slug: 'finance', colour: 'lime' })).toBe('hr');
    expect(agentColour({ slug: 'finance', colour: 'lime' }).cssVar).toBe('var(--agent-hr)');
    expect(agentColourKey({ slug: 'finance', colour: null })).toBe('finance');
    expect(agentColourKey({ slug: 'finance', colour: 'orange' })).toBe('finance');
    expect(automaticColourKey({ slug: 'finance' })).toBe('finance');
    const id = '5b1d3c0e-2f4a-4b8e-9c7d-1a2b3c4d5e6f';
    expect(agentColourKey({ id, colour: 'violet' })).toBe('coordinator');
    expect(agentColour({ id, colour: 'violet' }).letterClass).toBe('text-on-brand');
    expect(agentColour({ id, colour: 'amber' }).letterClass).toBe('text-agent-letter');
  });
});

describe('CR-012 avatar letter (design-system.md §7.3, EC-086)', () => {
  it('US-065 TC-251 the first visible character of a name, an emoji kept whole, else the e-mail', () => {
    expect(initialOf('Moaaz')).toBe('M');
    expect(initialOf('  moaaz')).toBe('M');
    expect(initialOf('محمد Moaaz')).toBe('م');
    expect(initialOf(`${String.fromCodePoint(0x1f642)} Moaaz`)).toBe(String.fromCodePoint(0x1f642));
    const family = String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467);
    expect(initialOf(`${family} Moaaz`)).toBe(family);
    expect(initialOf('owner@example.test')).toBe('O');
    expect(initialOf('')).toBe('?');
  });
});
