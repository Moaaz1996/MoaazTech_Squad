import { isAgentColourChoice, type AgentColourChoice } from '@/lib/agent-colours';

/**
 * CR-011 agent colours (design-system.md §2.4): every agent has its own colour for its avatar, its reply edge and
 * its chips. Built-in agents use the colour of their role; an agent the owner creates gets one from the same list,
 * chosen from its id (stable, no new data). The letter on the avatar is white or the deep ink, whichever keeps
 * ≥ 4.5:1 on that colour in both themes (the avatar colour does not change with the theme); see the unit test.
 *
 * CR-012 (FR-103, D-3): the owner may choose one of these colours for any agent (`Agent.colour`, a palette key such
 * as `lime`); null keeps the automatic colour above. The CSS tokens keep their role names (§2.4), so each palette
 * key (`choice`) maps to one token (`key`), e.g. `teal` → `--agent-finance`.
 */
export const AGENT_COLOURS = [
  { key: 'coordinator', choice: 'violet', hex: '#6d4aff', letter: 'light' },
  { key: 'business-analyst', choice: 'amber', hex: '#f59e0b', letter: 'dark' },
  { key: 'project-manager', choice: 'pink', hex: '#ec4899', letter: 'dark' },
  { key: 'legal', choice: 'rose', hex: '#e0567a', letter: 'dark' },
  { key: 'ux', choice: 'cyan', hex: '#06b6d4', letter: 'dark' },
  { key: 'finance', choice: 'teal', hex: '#0ea5a4', letter: 'dark' },
  { key: 'hr', choice: 'lime', hex: '#84cc16', letter: 'dark' },
  { key: 'tech-lead', choice: 'blue', hex: '#3b82f6', letter: 'dark' },
] as const satisfies readonly { key: string; choice: AgentColourChoice; hex: string; letter: string }[];

/** What a screen knows about an agent to colour it: its slug, its id and the owner's choice (CR-012). */
export interface AgentColourSource {
  slug?: string | null;
  id?: string | null;
  colour?: string | null;
}

export type AgentColourKey = (typeof AGENT_COLOURS)[number]['key'];

/** Built-in slugs whose colour key differs from the slug (the built-in "Product Manager" is the §2.4 pink). */
const SLUG_ALIASES: Record<string, AgentColourKey> = { 'product-manager': 'project-manager' };

/** A small stable hash (FNV-1a) of the agent id, so a custom agent keeps its colour on every screen. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The automatic colour (CR-011): the built-in role colour, or one chosen from the id. */
export function automaticColourKey(agent: { slug?: string | null; id?: string | null }): AgentColourKey {
  const slug = agent.slug ?? '';
  const known = SLUG_ALIASES[slug] ?? AGENT_COLOURS.find((c) => c.key === slug)?.key;
  if (known) return known;
  const seed = agent.id || slug;
  if (!seed) return 'coordinator';
  return AGENT_COLOURS[hash(seed) % AGENT_COLOURS.length]?.key ?? 'coordinator';
}

/** The colour an agent shows: the owner's choice (CR-012), else the automatic colour. */
export function agentColourKey(agent: AgentColourSource): AgentColourKey {
  if (isAgentColourChoice(agent.colour)) {
    const chosen = AGENT_COLOURS.find((c) => c.choice === agent.colour);
    if (chosen) return chosen.key;
  }
  return automaticColourKey(agent);
}

/** The palette key (CR-012 `AgentColour`) of a colour token. */
export function colourChoiceOf(key: AgentColourKey): AgentColourChoice {
  return (AGENT_COLOURS.find((c) => c.key === key) ?? AGENT_COLOURS[0]).choice;
}

/** The CSS colour (a token from globals.css) and the letter colour class for an agent. */
export function agentColour(agent: AgentColourSource): {
  key: AgentColourKey;
  cssVar: string;
  letterClass: string;
} {
  return colourToken(agentColourKey(agent));
}

/** The CSS variable and letter class of a colour token. */
export function colourToken(key: AgentColourKey): {
  key: AgentColourKey;
  cssVar: string;
  letterClass: string;
} {
  const entry = AGENT_COLOURS.find((c) => c.key === key) ?? AGENT_COLOURS[0];
  return {
    key,
    cssVar: `var(--agent-${key})`,
    letterClass: entry.letter === 'light' ? 'text-on-brand' : 'text-agent-letter',
  };
}
