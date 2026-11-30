import { getTranslations } from 'next-intl/server';

/**
 * DEF-019: tells the owner when work runs on the automatically chosen default model (no agent model or no
 * light model set), and which model that is when it is known.
 */
export async function DefaultModelNotice({
  agentsWithoutModel,
  lightModelMissing,
  defaultModel,
}: {
  agentsWithoutModel: number;
  lightModelMissing: boolean;
  defaultModel: string | null;
}) {
  if (agentsWithoutModel === 0 && !lightModelMissing) return null;
  const t = await getTranslations('agents');
  return (
    <section
      aria-labelledby="default-model-notice-title"
      className="mt-8 max-w-prose rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
      data-testid="default-model-notice"
    >
      <h2 id="default-model-notice-title" className="font-semibold">
        {t('defaultModelNoticeTitle')}
      </h2>
      <ul className="mt-2 list-disc ps-5">
        {agentsWithoutModel > 0 ? (
          <li>{t('defaultModelNoticeAgents', { count: agentsWithoutModel })}</li>
        ) : null}
        {lightModelMissing ? <li>{t('defaultModelNoticeLight')}</li> : null}
      </ul>
      <p className="mt-2">
        {defaultModel ? (
          <>
            {t.rich('defaultModelNoticeUses', {
              model: () => (
                <bdi dir="ltr" className="font-mono">
                  {defaultModel}
                </bdi>
              ),
            })}
          </>
        ) : (
          t('defaultModelNoticeUnknown')
        )}
      </p>
      <p className="mt-1">{t('defaultModelNoticeAction')}</p>
    </section>
  );
}
