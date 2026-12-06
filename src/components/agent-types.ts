import type { AgentColourChoice } from '@/lib/agent-colours';
import type { Locale } from '@/lib/i18n/config';

import type { Problem } from './api-client';

/** Agent as returned by API-026/028 (the page passes plain data to client components). */
export interface AgentView {
  id: string;
  slug: string;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  aliases: string[];
  isBuiltin: boolean;
  isCoordinator: boolean;
  enabled: boolean;
  model: { connectionId: string; modelId: string } | null;
  currentInstructionVersion: number;
  disclaimer: 'legal' | 'finance' | 'hr' | null;
  /** CR-012 (FR-103): the owner's chosen colour, or null for automatic. */
  colour: AgentColourChoice | null;
}

export interface ChatConnectionView {
  id: string;
  label: string;
  provider: string;
  role: 'primary' | 'backup';
}

export const MAX_INSTRUCTION_CHARS = 8000;
export const MAX_ENABLED_AGENTS = 20;

export function agentName(agent: Pick<AgentView, 'nameEn' | 'nameAr'>, locale: Locale): string {
  return locale === 'ar' ? agent.nameAr : agent.nameEn;
}

export function agentRole(agent: Pick<AgentView, 'roleEn' | 'roleAr'>, locale: Locale): string {
  return locale === 'ar' ? agent.roleAr : agent.roleEn;
}

/** "@BA, Analyst  محلل" → ["BA", "Analyst", "محلل"]. */
export function parseAliases(text: string): string[] {
  return text
    .split(/[\s,،]+/)
    .map((a) => a.trim().replace(/^@/, ''))
    .filter(Boolean);
}

/** Characters as the server counts them (code points, RULE-047). */
export function charCount(text: string): number {
  return [...text].length;
}

/** Error line for a failed request; names the conflicting agents for AGENT_NAME_TAKEN (EC-050). */
export function problemMessage(
  problem: Problem,
  locale: Locale,
  agents: AgentView[],
  nameTaken: (names: string) => string,
): string {
  if (problem.code === 'AGENT_NAME_TAKEN' && problem.agents?.length) {
    const names = problem.agents.map((ref) => {
      const known = agents.find((a) => a.id === ref.agentId);
      return known ? agentName(known, locale) : ref.name;
    });
    return `${problem.title} ${nameTaken(names.join('، '))}`;
  }
  return problem.title;
}
