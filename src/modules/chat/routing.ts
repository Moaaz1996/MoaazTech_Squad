import type { Db } from '@/lib/db/types';

import {
  findMentionSites,
  resolveMentions,
  spellings,
  suggest,
  withoutMentions,
  type AgentEntry,
  type ResolvedMention,
} from './mentions';
import * as repo from './repo';

/** RULE-003: more addressees than this need the owner's confirmation. */
export const MAX_AGENTS_WITHOUT_CONFIRMATION = 4;

export interface RoutingNotice {
  code: 'AGENT_NOT_FOUND' | 'AGENT_DISABLED' | 'AGENT_NOT_AVAILABLE';
  mention: string;
  /** Up to 3 closest agents (AGENT_NOT_FOUND) or the disabled agent itself, to offer "Enable" (AGENT_DISABLED); RULE-114: one for other members only. */
  suggestionIds: string[];
}

export interface Routing {
  mentions: ResolvedMention[];
  /** Enabled agents addressed by mentions, in mention order, each once (RULE-001, RULE-006, EC-005). */
  addresseeIds: string[];
  notices: RoutingNotice[];
  /** `@team` was used (RULE-003: always confirm). */
  team: boolean;
  /** The message without mentions (RULE-009 empty check). */
  rest: string;
}

/** Text without "@word" tokens, for language detection (no database needed). */
export function withoutMentionsText(content: string): string {
  return content.replace(/(^|[^\p{L}\p{N}_.+-])@\S+/gu, '$1');
}

/** Parses and resolves the mentions of an owner message against the account's agents. */
export async function route(
  db: Db,
  accountId: string,
  content: string,
  agents: repo.AgentLite[],
): Promise<Routing> {
  const sites = findMentionSites(content);
  const values = spellings(sites);
  const norms = await repo.normalizeAll(db, values);
  const normalized = new Map(values.map((v, i) => [v, norms[i] ?? '']));
  const entries: AgentEntry[] = agents.map((a) => ({ id: a.id, enabled: a.enabled, norms: a.norms }));
  const mentions = resolveMentions(sites, normalized, entries);

  const addresseeIds: string[] = [];
  const notices: RoutingNotice[] = [];
  let team = false;
  for (const m of mentions) {
    if (m.kind === 'team') {
      team = true;
      for (const a of agents) if (a.enabled && !addresseeIds.includes(a.id)) addresseeIds.push(a.id);
    } else if (m.kind === 'agent') {
      const agent = agents.find((a) => a.id === m.agentId);
      if (!agent) continue;
      if (!agent.enabled) {
        const code = agent.available ? 'AGENT_DISABLED' : 'AGENT_NOT_AVAILABLE';
        if (!notices.some((n) => n.code === code && n.suggestionIds[0] === agent.id)) {
          notices.push({ code, mention: m.mention, suggestionIds: [agent.id] });
        }
      } else if (!addresseeIds.includes(agent.id)) {
        addresseeIds.push(agent.id);
      }
    } else {
      const norm = normalized.get(m.mention) ?? m.mention.toLowerCase();
      notices.push({ code: 'AGENT_NOT_FOUND', mention: m.mention, suggestionIds: suggest(norm, entries) });
    }
  }
  return { mentions, addresseeIds, notices, team, rest: withoutMentions(content, mentions) };
}
