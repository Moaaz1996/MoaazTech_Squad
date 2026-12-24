import { setRequestLocale } from 'next-intl/server';

import { chatConnections } from '@/app/_server/agents-page';
import { container } from '@/app/_server/container';
import { processorsFor } from '@/app/_server/processors';
import { currentAdmin } from '@/app/_server/session';
import { AiConnectionsManager } from '@/components/ai-connections-manager';
import { DefaultModelNotice } from '@/components/default-model-notice';
import { LightModelForm } from '@/components/light-model-form';
import { isLocale } from '@/lib/i18n/config';
import { PROVIDER_INFO } from '@/modules/privacy';

/** US-002, US-003, US-005: AI connections, transfer notices, processors; US-010 light model. */
export default async function AiSettingsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentAdmin();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  const c = container();
  const [connections, acks, processors, chat, settings, agents] = await Promise.all([
    c.ai.list(user.accountId),
    c.notices.list(user.accountId),
    processorsFor(user.accountId, locale),
    chatConnections(user.accountId),
    c.settings.get(user.accountId),
    c.agents.list(user.accountId, { enabled: true }),
  ]);
  // DEF-019: which work falls back to the default model, and which model that is (when it can be resolved).
  const agentsWithoutModel = agents.filter((a) => !a.model).length;
  const lightModelMissing = !settings.lightModel;
  const defaultModel =
    chat.length > 0 && (agentsWithoutModel > 0 || lightModelMissing)
      ? ((await c.gateway.resolveModel(user.accountId, null).catch(() => null))?.modelId ?? null)
      : null;
  const version = c.notices.currentNoticeVersion;
  return (
    <>
      <AiConnectionsManager
        noticeVersion={version}
        providers={PROVIDER_INFO}
        connections={connections}
        acknowledged={acks.filter((a) => a.noticeVersion === version).map((a) => a.provider)}
        processors={processors}
      />
      {chat.length > 0 ? (
        <DefaultModelNotice
          agentsWithoutModel={agentsWithoutModel}
          lightModelMissing={lightModelMissing}
          defaultModel={defaultModel}
        />
      ) : null}
      <LightModelForm key={chat.map((x) => x.id).join()} connections={chat} initial={settings.lightModel} />
    </>
  );
}
