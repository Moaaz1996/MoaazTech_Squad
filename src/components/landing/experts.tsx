import type { ReactNode } from 'react';

import { AGENT_COLOURS, type AgentColourKey } from '../ui/agent-colour';

/** CR-029: the eight experts of the landing page, each with the colour it has in the app (design-system.md §2.4). */
export type ExpertKey = 'coordinator' | 'analyst' | 'product' | 'legal' | 'ux' | 'finance' | 'hr' | 'tech';

const GLYPHS: Record<ExpertKey, ReactNode> = {
  coordinator: <path d="M12 7v5l3.2 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z" />,
  analyst: <path d="M4.5 6h6v4.5h-6zM13.5 13.5h6V18h-6zM7.5 10.5v5.3h6M10.5 8.2h6v5.3" />,
  product: <path d="m12 3.5 8 4.4v8.2l-8 4.4-8-4.4V7.9zM4 7.9l8 4.4 8-4.4M12 12.3v8.2" />,
  legal: <path d="M12 4v16M7.5 20h9M5 7h14M5 7l-2.5 6a2.7 2.7 0 0 0 5 0zM19 7l-2.5 6a2.7 2.7 0 0 0 5 0z" />,
  ux: <path d="m5 4 14 6.5-6 2-2.2 6.2z" />,
  finance: <path d="M4 20h16M6.5 16.5v-4M12 16.5V8M17.5 16.5V4.5" />,
  hr: (
    <path d="M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11ZM3.5 19.5c.3-3.4 2.5-5.2 5.5-5.2s5.2 1.8 5.5 5.2M16 11.2a2.6 2.6 0 1 0-.9-5.05M17.2 14.5c2 .5 3.2 2.2 3.4 5" />
  ),
  tech: <path d="m8 7.5-4.5 4.5L8 16.5M16 7.5l4.5 4.5-4.5 4.5M13.7 5l-3.4 14" />,
};

const COLOUR_KEYS: Record<ExpertKey, AgentColourKey> = {
  coordinator: 'coordinator',
  analyst: 'business-analyst',
  product: 'project-manager',
  legal: 'legal',
  ux: 'ux',
  finance: 'finance',
  hr: 'hr',
  tech: 'tech-lead',
};

export interface Expert {
  key: ExpertKey;
  /** For the canvas, which cannot read CSS variables. */
  hex: string;
  /** For styles. */
  colour: string;
  lightLetter: boolean;
}

export const EXPERTS: readonly Expert[] = (Object.keys(COLOUR_KEYS) as ExpertKey[]).map((key) => {
  const token = AGENT_COLOURS.find((c) => c.key === COLOUR_KEYS[key]) ?? AGENT_COLOURS[0];
  return { key, hex: token.hex, colour: `var(--agent-${token.key})`, lightLetter: token.letter === 'light' };
});

export function expert(key: ExpertKey): Expert {
  return EXPERTS.find((e) => e.key === key) as Expert;
}

/** The sign alone. */
export function ExpertSign({ who, line = 1.8 }: { who: Expert; line?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={line}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPHS[who.key]}
    </svg>
  );
}

/** The round mark of an expert: colour and sign. Decorative; the name stands beside it. */
export function ExpertOrb({ who, className = '' }: { who: Expert; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`ld-orb ${className}`.trim()}
      data-letter={who.lightLetter ? 'light' : 'dark'}
      style={{ '--orb': who.colour } as React.CSSProperties}
    >
      <ExpertSign who={who} />
    </span>
  );
}
