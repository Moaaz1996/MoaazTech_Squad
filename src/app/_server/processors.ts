import type { Locale } from '@/lib/i18n/config';
import { messagesFor } from '@/lib/i18n/messages';
import { PROVIDER_INFO } from '@/modules/privacy';
import { configuredProcessors } from '@/modules/settings';

import { container } from './container';

export interface ProcessorView {
  name: string;
  purpose: string;
  dataReceived: string;
  country: string;
  policyUrl?: string;
}

/** API-013 / NFR-007: configured platform processors plus each AI provider the owner connected. */
export async function processorsFor(accountId: string, locale: Locale): Promise<ProcessorView[]> {
  const c = container();
  const t = messagesFor(locale).processors;
  const platform = configuredProcessors(c.env).map((p) => ({
    name: t[p.key].name,
    purpose: t[p.key].purpose,
    dataReceived: t[p.key].dataReceived,
    country: t[p.key].country,
  }));
  const providers = [...new Set((await c.ai.list(accountId)).map((conn) => conn.provider))].map(
    (provider) => {
      const info = PROVIDER_INFO[provider];
      return {
        name: info.displayName,
        purpose: t.aiProvider.purpose,
        dataReceived: t.aiProvider.dataReceived,
        country: t.aiProvider.country,
        ...(info.policyUrl ? { policyUrl: info.policyUrl } : {}),
      };
    },
  );
  return [...platform, ...providers];
}
