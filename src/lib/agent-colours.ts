/**
 * CR-012 (FR-103, D-3): the agent colour keys the owner can choose, in the order of design-system.md §2.4. Stored
 * in `agent.colour` (null = automatic) and sent as `Agent.colour` (openapi.yaml `AgentColour`). Shared by the
 * agents module (API-114 validation) and the colour picker.
 */
export const AGENT_COLOUR_KEYS = ['violet', 'amber', 'pink', 'rose', 'cyan', 'teal', 'lime', 'blue'] as const;
export type AgentColourChoice = (typeof AGENT_COLOUR_KEYS)[number];

export function isAgentColourChoice(value: unknown): value is AgentColourChoice {
  return typeof value === 'string' && (AGENT_COLOUR_KEYS as readonly string[]).includes(value);
}
