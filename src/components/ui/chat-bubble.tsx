import type { CSSProperties, ReactNode } from 'react';

import { agentColour } from './agent-colour';
import { AgentAvatar, type AgentIdentity } from './agent-avatar';

/**
 * CR-011 chat bubble (design-system.md §8): the owner's message on the strong brand gradient with white text
 * (DEV-118) at the inline end; an agent's reply on `--surface-2` with the agent's colour on its inline-start edge
 * and the agent's avatar beside it. The wrapper is the list item; the caller passes its attributes.
 */
export function bubbleClasses(owner: boolean): string {
  return owner
    ? 'rounded-[18px] rounded-se-md bg-brand-gradient-strong px-4 py-2.5 text-on-brand shadow-card [&_a]:text-on-brand'
    : 'relative rounded-[18px] rounded-ss-md border border-line bg-surface-2 px-4 py-2.5 text-ink before:absolute before:inset-y-3 before:-start-px before:w-[3px] before:rounded-full before:bg-[var(--agent-colour)]';
}

export function ChatRow({
  owner,
  agent,
  children,
}: {
  owner: boolean;
  agent?: AgentIdentity | null;
  children: ReactNode;
}) {
  if (owner) return <div className="flex min-w-0 justify-end">{children}</div>;
  return (
    <div
      className="flex min-w-0 items-start gap-2.5"
      style={{ '--agent-colour': agentColour(agent ?? { name: '' }).cssVar } as CSSProperties}
    >
      {agent ? <AgentAvatar agent={agent} className="mt-6" /> : <span className="size-8 shrink-0" />}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Three dots that bounce while an agent writes (1.2 s loop; static under reduced motion). */
export function TypingDots({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-mute" data-testid="typing">
      <span aria-hidden="true" className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-2">
        <span className="size-1.5 animate-typing rounded-full bg-accent" />
        <span className="size-1.5 animate-typing rounded-full bg-accent [animation-delay:150ms]" />
        <span className="size-1.5 animate-typing rounded-full bg-accent [animation-delay:300ms]" />
      </span>
      <span>{label}</span>
    </span>
  );
}
