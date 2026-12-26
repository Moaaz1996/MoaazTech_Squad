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
  const provider = await container().gateway.primaryProvider(accountId, null);
  return provider ? transferNoticeFor(accountId, [provider]) : null;
}

/** The first of these providers whose notice (RULE-012) is still to be acknowledged. */
export async function transferNoticeFor(
  accountId: string,
  providers: readonly string[],
): Promise<UploadNotice | null> {
  if (providers.length === 0) return null;
  const { notices } = container();
  const noticeVersion = notices.currentNoticeVersion;
  const acks = await notices.list(accountId);
  const provider = providers.find(
    (p) => isAiProvider(p) && !acks.some((a) => a.provider === p && a.noticeVersion === noticeVersion),
  );
  if (!provider || !isAiProvider(provider)) return null;
  return { provider, ...PROVIDER_INFO[provider], noticeVersion };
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
