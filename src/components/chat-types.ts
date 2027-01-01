import type { Locale } from '@/lib/i18n/config';

/** Shapes from openapi.yaml used by the chat screens (plain data from the API). */
export interface AgentRefView {
  agentId: string;
  name: string;
}

export interface ThreadView {
  id: string;
  title: string;
  status: 'active' | 'archived' | 'trashed';
  pinned: boolean;
  /** CR-012 (RULE-080): when the thread was pinned. */
  pinnedAt?: string | null;
  lastMessageAt: string | null;
  lastAddressees?: AgentRefView[];
  /** RULE-187, in lists: every agent of the conversation; `agentId` null: a deleted agent. */
  agents?: { agentId: string | null; name: string }[];
  purgeAt: string | null;
  createdAt: string;
}

export interface MessageView {
  id: string;
  threadId: string;
  authorType: 'owner' | 'agent' | 'system';
  agent: AgentRefView | null;
  content: string;
  status: 'queued' | 'streaming' | 'complete' | 'incomplete' | 'stopped' | 'failed';
  mode: 'single' | 'multi' | 'review' | 'consolidated' | null;
  round: number | null;
  turnId: string | null;
  systemCode: string | null;
  citations?: CitationView[];
  documentIds?: string[];
  /** RULE-164: the skill that the person chose for this message. */
  skill?: { agentId: string; name: string | null } | null;
  rating?: 'good' | 'needs_correction' | null;
  /** CR-009 (RULE-078, D-8): the knowledge card under an agent reply, up to 5 lines. */
  knowledgeQuestions?: KnowledgeQuestionView[];
  moreKnowledgeQuestions?: number;
  createdAt: string;
}

/** API KnowledgeQuestion (CR-009, RULE-078). */
export interface KnowledgeQuestionView {
  proposalId: string;
  flag: 'duplicate' | 'conflict';
  relatedKbItemId?: string;
  existingText: string;
  newText: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  choice: KnowledgeChoice | null;
  expiresAt: string;
}

export type KnowledgeChoice = 'keep_old' | 'use_new' | 'keep_both';

/** API Citation (RULE-014). */
export interface CitationView {
  kind: 'web' | 'kb' | 'document' | 'expertise' | 'mail' | 'meeting';
  title: string;
  url: string | null;
  accessedAt: string | null;
  kbItemId: string | null;
  documentId: string | null;
  stale: boolean;
}

export interface PageView<T> {
  items: T[];
  nextCursor: string | null;
}

export interface RoutingNoticeView {
  code: string;
  mention: string;
  suggestions?: AgentRefView[];
}

export interface SendAccepted {
  messageId: string;
  turnId: string;
  addressees: AgentRefView[];
  notices: RoutingNoticeView[];
  queued: boolean;
}

/** Agent data the composer needs for autocomplete, labels and the picker. */
export interface ChatAgent {
  id: string;
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  aliases: string[];
  enabled: boolean;
  /** Built-in agents only: picks the agent colour (design-system.md §2.4); custom agents get one from the id. */
  slug?: string | null;
  /** CR-012 (FR-103): the owner's chosen colour; null or absent = automatic. */
  colour?: string | null;
}

/** API `AgentSkill` (API-250). */
export interface SkillView {
  agentId: string;
  key: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  hintEn: string;
  hintAr: string;
}

export const MAX_MESSAGE_CHARS = 20_000;
export const MAX_AGENTS_WITHOUT_CONFIRMATION = 4;

const FINAL = new Set(['complete', 'incomplete', 'stopped', 'failed']);
export const isFinal = (m: MessageView) => FINAL.has(m.status);

/** The "@word" being typed at the caret, if any (for autocomplete). */
export function mentionAtCaret(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at === -1) return null;
  const query = before.slice(at + 1);
  if (/\s/u.test(query)) return null;
  const prev = at > 0 ? before[at - 1] : ' ';
  if (prev && /[\p{L}\p{N}_.+-]/u.test(prev)) return null; // inside an e-mail address
  return { start: at, query };
}

export interface MentionOption {
  key: string;
  /** Inserted after "@". */
  insert: string;
  label: string;
  role: string;
}

/** Enabled agents whose name or alias starts with the typed text, plus @team (RULE-003). */
export function mentionOptions(
  agents: ChatAgent[],
  query: string,
  locale: Locale,
  teamLabel: string,
): MentionOption[] {
  const q = query.toLowerCase();
  const options: MentionOption[] = [];
  for (const a of agents) {
    if (!a.enabled) continue;
    const names = [...a.aliases, a.nameEn, a.nameAr];
    const hit = names.find((n) => n.toLowerCase().startsWith(q)) ?? (q === '' ? a.aliases[0] : undefined);
    if (!hit) continue;
    options.push({
      key: a.id,
      insert: hit.includes(' ') ? hit.replaceAll(' ', '_') : hit,
      label: locale === 'ar' ? a.nameAr : a.nameEn,
      role: locale === 'ar' ? a.roleAr : a.roleEn,
    });
  }
  const team = locale === 'ar' ? 'الفريق' : 'team';
  if (team.startsWith(q) || 'team'.startsWith(q)) {
    options.push({ key: 'team', insert: team, label: `@${team}`, role: teamLabel });
  }
  return options.slice(0, 8);
}
