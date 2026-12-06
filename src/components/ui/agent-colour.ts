/**
 * CR-011 agent colours (design-system.md §2.4): every agent has its own colour for its avatar, its reply edge and
 * its chips. Built-in agents use the colour of their role; an agent the owner creates gets one from the same list,
 * chosen from its id (stable, no new data). The letter on the avatar is white or the deep ink, whichever keeps
 * ≥ 4.5:1 on that colour in both themes (the avatar colour does not change with the theme); see the unit test.
 */
export const AGENT_COLOURS = [
  { key: 'coordinator', hex: '#6d4aff', letter: 'light' },
  { key: 'business-analyst', hex: '#f59e0b', letter: 'dark' },
  { key: 'project-manager', hex: '#ec4899', letter: 'dark' },
  { key: 'legal', hex: '#e0567a', letter: 'dark' },
  { key: 'ux', hex: '#06b6d4', letter: 'dark' },
  { key: 'finance', hex: '#0ea5a4', letter: 'dark' },
  { key: 'hr', hex: '#84cc16', letter: 'dark' },
  { key: 'tech-lead', hex: '#3b82f6', letter: 'dark' },
] as const;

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

export function agentColourKey(agent: { slug?: string | null; id?: string | null }): AgentColourKey {
  const slug = agent.slug ?? '';
  const known = SLUG_ALIASES[slug] ?? AGENT_COLOURS.find((c) => c.key === slug)?.key;
  if (known) return known;
  const seed = agent.id || slug;
  if (!seed) return 'coordinator';
  return AGENT_COLOURS[hash(seed) % AGENT_COLOURS.length]?.key ?? 'coordinator';
}

/** The CSS colour (a token from globals.css) and the letter colour class for an agent. */
export function agentColour(agent: { slug?: string | null; id?: string | null }): {
  key: AgentColourKey;
  cssVar: string;
  letterClass: string;
} {
  const key = agentColourKey(agent);
  const entry = AGENT_COLOURS.find((c) => c.key === key) ?? AGENT_COLOURS[0];
  return {
    key,
    cssVar: `var(--agent-${key})`,
    letterClass: entry.letter === 'light' ? 'text-on-brand' : 'text-agent-letter',
  };
}
