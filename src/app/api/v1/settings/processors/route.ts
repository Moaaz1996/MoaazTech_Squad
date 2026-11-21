import { container } from '@/app/_server/container';
import { requireOwner } from '@/app/_server/guards';
import { jsonResponse, withApi } from '@/lib/http';
import { messagesFor } from '@/lib/i18n/messages';
import { PROVIDER_INFO } from '@/modules/privacy';
import { configuredProcessors } from '@/modules/settings';

// API-013 (US-005, NFR-007, RULE-012, RULE-061): processors from configuration + the owner's AI connections.
export const dynamic = 'force-dynamic';

export const GET = withApi('GET /api/v1/settings/processors', async (request, ctx) => {
  const user = await requireOwner(request);
  const c = container();
  const t = messagesFor(ctx.locale).processors;
  const platform = configuredProcessors(c.env).map((p) => ({
    name: t[p.key].name,
    purpose: t[p.key].purpose,
    dataReceived: t[p.key].dataReceived,
    country: t[p.key].country,
  }));
  const providers = [...new Set((await c.ai.list(user.accountId)).map((conn) => conn.provider))].map(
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
  return jsonResponse([...platform, ...providers]);
});
