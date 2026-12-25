import type { AgentColourChoice } from '@/lib/agent-colours';
import type { Locale } from '@/lib/i18n/config';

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
  /** RULE-146: it takes a place of the plan, also while it is off. */
  chosen: boolean;
  /** RULE-114: every member of the organization, or chosen ones. */
  availability: 'all' | 'chosen';
  /** The signed-in person may use it. */
  availableToMe: boolean;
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
