import type { CSSProperties } from 'react';

import { agentColour, colourChoiceOf } from './agent-colour';
import { initialOf } from './avatar';

export interface AgentIdentity {
  id?: string | null;
  slug?: string | null;
  /** CR-012 (FR-103): the owner's chosen palette key, or null / absent for the automatic colour. */
  colour?: string | null;
  name: string;
}

const SIZES = {
  sm: 'size-6 rounded-[8px] text-[11px]',
  md: 'size-8 rounded-[10px] text-[13px]',
  lg: 'size-12 rounded-[15px] text-lg',
} as const;

/**
 * CR-011 agent avatar (design-system.md §2.4, §8): the agent's colour with the first letter of its name.
 * Decorative: the agent's name is always written next to it (or given by the group's label).
 */
export function AgentAvatar({
  agent,
  size = 'md',
  className = '',
}: {
  agent: AgentIdentity;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const colour = agentColour(agent);
  return (
    <span
      aria-hidden="true"
      data-testid="agent-avatar"
      data-agent-colour={colour.key}
      data-colour={colourChoiceOf(colour.key)}
      style={{ backgroundColor: colour.cssVar } as CSSProperties}
      className={`grid shrink-0 place-items-center font-display font-semibold ${colour.letterClass} ${SIZES[size]} ${className}`.trim()}
    >
      {initialOf(agent.name)}
    </span>
  );
}

/**
 * CR-011 avatar group (design-system.md §8): the agents of a multi-agent conversation, overlapping, with one
 * accessible name listing them. Shows up to `max` avatars and "+n" for the rest.
 */
export function AvatarGroup({
  agents,
  label,
  max = 4,
  size = 'sm',
}: {
  agents: AgentIdentity[];
  /** The accessible name, e.g. "Agents in this conversation: Legal, Finance". */
  label: string;
  max?: number;
  size?: keyof typeof SIZES;
}) {
  if (agents.length === 0) return null;
  const shown = agents.slice(0, max);
  const rest = agents.length - shown.length;
  return (
    <span role="img" aria-label={label} className="group inline-flex items-center" data-testid="avatar-group">
      {shown.map((agent, i) => (
        <AgentAvatar
          key={agent.id ?? agent.name}
          agent={agent}
          size={size}
          className={`ring-2 ring-surface transition-transform duration-200 ease-spring group-hover:-translate-y-0.5 ${
            i > 0 ? '-ms-1.5' : ''
          }`}
        />
      ))}
      {rest > 0 ? (
        <span
          aria-hidden="true"
          className={`-ms-1.5 grid place-items-center bg-surface-2 font-semibold text-mute ring-2 ring-surface ${SIZES[size]}`}
        >
          <bdi dir="ltr">+{rest}</bdi>
        </span>
      ) : null}
    </span>
  );
}
