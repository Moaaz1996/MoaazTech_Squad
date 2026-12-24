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

/** Agents for scope pickers (RULE-017). */
export async function agentChoices(accountId: string) {
  return (await container().agents.list(accountId, { own: true })).map((a) => ({
    id: a.id,
    nameEn: a.nameEn,
    nameAr: a.nameAr,
  }));
}
