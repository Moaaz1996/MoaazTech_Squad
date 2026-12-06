import type { CSSProperties, ReactNode } from 'react';

import { agentColour, colourChoiceOf } from './agent-colour';

/** CR-011 chip / badge tones (design-system.md §2.3): status text on its own tint, ≥ 4.5:1 in both themes. */
export type ChipTone = 'ok' | 'warn' | 'err' | 'info' | 'neutral' | 'accent';

const TONES: Record<ChipTone, string> = {
  ok: 'bg-ok-bg text-ok',
  warn: 'bg-warn-bg text-warn',
  err: 'bg-err-bg text-err',
  info: 'bg-info-bg text-info',
  neutral: 'bg-surface-2 text-mute',
  accent: 'bg-accent-soft text-accent-ink',
};

export function chipClasses(tone: ChipTone = 'neutral'): string {
  return `inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${TONES[tone]}`;
}

export function Chip({
  tone = 'neutral',
  children,
  className = '',
  ...rest
}: {
  tone?: ChipTone;
  children: ReactNode;
  className?: string;
  'data-testid'?: string;
  'data-status'?: string;
}) {
  return (
    <span className={`${chipClasses(tone)} ${className}`.trim()} {...rest}>
      {children}
    </span>
  );
}

/** An agent's name as a chip with a dot in the agent's colour (design-system.md §2.4). */
export function AgentChip({
  agent,
  children,
}: {
  agent: { id?: string | null; slug?: string | null; colour?: string | null };
  children: ReactNode;
}) {
  const colour = agentColour(agent);
  return (
    <span className={chipClasses('neutral') + ' text-ink'} data-testid="agent-chip">
      <span
        aria-hidden="true"
        className="size-2 rounded-full"
        data-colour={colourChoiceOf(colour.key)}
        style={{ backgroundColor: colour.cssVar } as CSSProperties}
      />
      <bdi>{children}</bdi>
    </span>
  );
}
