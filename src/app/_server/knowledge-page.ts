import { PROVIDER_INFO, isAiProvider } from '@/modules/privacy';

import { container } from './container';

/** What the upload screens need for the RULE-012 notice before the first upload (US-005, FR-016). */
export interface UploadNotice {
  provider: string;
  displayName: string;
  policyUrl: string | null;
  noticeVersion: number;
}

/** The notice to show before uploading, or null when the AI provider's notice is already acknowledged. */
export async function uploadNoticeFor(accountId: string): Promise<UploadNotice | null> {
  const c = container();
  const provider = await c.gateway.primaryProvider(accountId, null);
  if (!provider || !isAiProvider(provider)) return null;
  const version = c.notices.currentNoticeVersion;
  const acks = await c.notices.list(accountId);
  if (acks.some((a) => a.provider === provider && a.noticeVersion === version)) return null;
  return { provider, ...PROVIDER_INFO[provider], noticeVersion: version };
}

/** Agents for scope pickers (RULE-017), and the names of agents that are gone but have knowledge (EC-312). */
export function agentChoices() {
  return container().kb.agents();
}

/** What the Files and Knowledge items tabs need (US-155, RULE-158). */
export async function knowledgePage(userId: string) {
  const { kb } = container();
  const [agents, people, lost] = await Promise.all([kb.agents(), kb.teamPeople(), kb.lostKnowledge()]);
  // `null` in a personal account: nobody to share with.
  return { agents, team: people.length > 0 ? people.filter((p) => p.id !== userId) : null, lost };
}

/** The lists are loaded again after the question about lost knowledge was answered. */
export const lostKey = (lost: { agentIds: string[] } | null) => lost?.agentIds.join() ?? 'none';
