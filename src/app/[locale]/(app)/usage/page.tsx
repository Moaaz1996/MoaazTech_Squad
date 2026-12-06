import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { BudgetForm, PriceTableForm } from '@/components/usage-forms';
import { intlLocaleOf, isLocale, type Locale } from '@/lib/i18n/config';
import { usageQuerySchema } from '@/modules/usage';
import { nonCredentialFormProps, nonCredentialInputProps } from '@/components/form-fields';
import { buttonClasses } from '@/components/ui/button';
import { INPUT_INLINE } from '@/components/ui/field';
import { CARD, PageHeader, SECTION_TITLE } from '@/components/ui/card';
import { AgentChip } from '@/components/ui/chip';
import { Table } from '@/components/ui/table';

/** US-006 cost meter, budget and prices; US-049 dashboard (FR-052, FR-056): counts and estimates only. */
export default async function UsagePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const user = await currentUser();
  if (!user || !isLocale(locale)) return null; // the layout redirects signed-out visitors
  const t = await getTranslations('usage');
  const query = usageQuerySchema.safeParse({ month: (await searchParams).month });
  const month = query.success ? query.data.month : undefined;
  const c = container();
  const [d, prices, connections, agents] = await Promise.all([
    c.usageStats.dashboard(user.accountId, month),
    c.usageStats.prices(user.accountId),
    c.ai.list(user.accountId),
    c.agents.list(user.accountId),
  ]);
  // CR-012 (FR-103): each agent's chip shows its colour (the owner's choice, else the automatic one).
  const agentById = new Map(agents.map((a) => [a.id, a]));
  const colourOf = (agentId: string) => {
    const a = agentById.get(agentId);
    return { id: agentId, slug: a?.isBuiltin ? a.slug : null, colour: a?.colour ?? null };
  };
  const numbers = new Intl.NumberFormat(intlLocaleOf(locale as Locale));
  const usd = (micros: number) => {
    const dollars = micros / 1_000_000;
    const digits = micros > 0 && micros < 10_000 ? 4 : 2;
    return `US$${dollars.toFixed(digits)}`;
  };
  const minutes = (seconds: number) => numbers.format(Math.round((seconds / 60) * 10) / 10);
  const budgetLine = d.budget
    ? d.budget.unit === 'usd'
      ? t('budgetOfUsd', { spent: usd(d.spentMicrosUsd), budget: usd(d.budget.amountMicrosUsd ?? 0) })
      : t('budgetOfTokens', {
          used: numbers.format(d.tokensIn + d.tokensOut),
          budget: numbers.format(d.budget.tokens ?? 0),
        })
    : t('noBudget');
  const name = (a: { nameEn: string; nameAr: string }) => (locale === 'ar' ? a.nameAr : a.nameEn);
  const percent = d.percentOfBudget;
  const tile = `${CARD} p-3 sm:p-4`;
  const money = (micros: number) => <bdi dir="ltr">{usd(micros)}</bdi>;

  return (
    <>
      <PageHeader title={t('title')} />
      <form {...nonCredentialFormProps} method="get" className={`${CARD} flex flex-wrap items-end gap-3 p-4`}>
        <label className="text-sm font-medium">
          {t('month')}
          <input
            {...nonCredentialInputProps}
            type="month"
            name="month"
            defaultValue={d.month}
            dir="ltr"
            className={`mt-1 block ${INPUT_INLINE}`}
          />
        </label>
        <button type="submit" className={buttonClasses('secondary')}>
          {t('show')}
        </button>
        <p className="text-sm text-mute">{t('zoneNote', { zone: d.timeZone })}</p>
      </form>

      <section aria-labelledby="meter-title" className={`${CARD} mt-6 p-4 sm:p-6`}>
        <h2 id="meter-title" className={SECTION_TITLE}>
          {t('meterTitle')}
        </h2>
        <p className="mt-2 font-display text-3xl font-bold tabular-nums" data-testid="usage-spent">
          <bdi dir="ltr">{usd(d.spentMicrosUsd)}</bdi>
        </p>
        <p className="mt-1 text-sm text-mute" data-testid="usage-budget">
          {budgetLine}
          {percent !== null ? ` · ${numbers.format(percent)} %` : ''}
        </p>
        {percent !== null ? (
          <div
            className="mt-3 h-2.5 w-full max-w-md overflow-hidden rounded-full bg-surface-2"
            role="meter"
            aria-label={t('meterTitle')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, percent)}
          >
            <div
              className={`h-full rounded-full ${percent >= 100 ? 'bg-err' : percent >= 80 ? 'bg-warn' : 'bg-brand-gradient-strong'}`}
              style={{ width: `${Math.min(100, percent)}%` }}
            />
          </div>
        ) : null}
        {d.hardStopActive ? (
          <p
            className="mt-3 rounded-control border border-err/40 bg-err-bg p-3 text-sm text-err"
            role="status"
          >
            {t('hardStopActive')}
          </p>
        ) : null}
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {(
            [
              ['tokensIn', numbers.format(d.tokensIn)],
              ['tokensOut', numbers.format(d.tokensOut)],
              ['audioMinutes', minutes(d.audioSeconds)],
              ['searchCalls', numbers.format(d.searchCallsUsed)],
            ] as const
          ).map(([key, value]) => (
            <div key={key} className="rounded-control bg-surface-2 p-3">
              <dt className="text-mute">{t(key)}</dt>
              <dd className="mt-0.5 font-display text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="quality-title" className="mt-8">
        <h2 id="quality-title" className={SECTION_TITLE}>
          {t('qualityTitle')}
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className={tile}>
            <dt className="text-mute">{t('kbPromoted')}</dt>
            <dd className="font-display text-xl font-bold tabular-nums" data-testid="usage-kb-promoted">
              {numbers.format(d.kbItemsPromoted)}
            </dd>
          </div>
          {d.daysUsedPerWeek.map((w) => (
            <div key={w.weekStart} className={tile}>
              <dt className="text-mute">
                {t('weekOf')} <bdi dir="ltr">{w.weekStart}</bdi>
              </dt>
              <dd
                className="font-display text-xl font-bold tabular-nums"
                data-testid={`usage-week-${w.weekStart}`}
              >
                {t('daysUsed', { days: w.days })}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-4">
          <Table
            caption={t('perAgent')}
            testId="usage-agents"
            rows={d.agents}
            rowKey={(a) => a.agentId}
            rowHeader
            empty={t('nothingYet')}
            mobile="cards"
            columns={[
              {
                key: 'agent',
                header: t('agent'),
                cell: (a) => <AgentChip agent={colourOf(a.agentId)}>{name(a)}</AgentChip>,
              },
              {
                key: 'messages',
                header: t('messages'),
                numeric: true,
                cell: (a) => numbers.format(a.messages),
              },
              {
                key: 'good',
                header: t('ratingsGood'),
                numeric: true,
                cell: (a) => numbers.format(a.ratingsGood),
              },
              {
                key: 'corrected',
                header: t('ratingsCorrected'),
                numeric: true,
                cell: (a) => numbers.format(a.ratingsCorrected),
              },
              {
                key: 'tokens',
                header: t('tokens'),
                numeric: true,
                cell: (a) => numbers.format(a.tokensIn + a.tokensOut),
              },
              { key: 'cost', header: t('cost'), numeric: true, cell: (a) => money(a.spentMicrosUsd) },
            ]}
          />
        </div>
      </section>

      <section className="mt-8">
        <Table
          caption={t('perModel')}
          testId="usage-models"
          rows={d.perModel}
          rowKey={(m) => m.modelId}
          rowHeader
          empty={t('nothingYet')}
          mobile="scroll"
          columns={[
            {
              key: 'model',
              header: t('model'),
              className: 'font-mono font-normal',
              cell: (m) => <bdi dir="ltr">{m.modelId}</bdi>,
            },
            { key: 'in', header: t('tokensIn'), numeric: true, cell: (m) => numbers.format(m.tokensIn) },
            { key: 'out', header: t('tokensOut'), numeric: true, cell: (m) => numbers.format(m.tokensOut) },
            { key: 'audio', header: t('audioMinutes'), numeric: true, cell: (m) => minutes(m.audioSeconds) },
            { key: 'cost', header: t('cost'), numeric: true, cell: (m) => money(m.spentMicrosUsd) },
          ]}
        />
      </section>

      <section className="mt-8">
        <Table
          caption={t('perDay')}
          testId="usage-days"
          rows={d.perDay}
          rowKey={(day) => day.date}
          rowHeader
          empty={t('nothingYet')}
          mobile="cards"
          columns={[
            {
              key: 'day',
              header: t('day'),
              className: 'font-normal tabular-nums',
              cell: (day) => <bdi dir="ltr">{day.date}</bdi>,
            },
            {
              key: 'tokens',
              header: t('tokens'),
              numeric: true,
              cell: (day) => numbers.format(day.tokensIn + day.tokensOut),
            },
            {
              key: 'audio',
              header: t('audioMinutes'),
              numeric: true,
              cell: (day) => minutes(day.audioSeconds),
            },
            { key: 'cost', header: t('cost'), numeric: true, cell: (day) => money(day.spentMicrosUsd) },
          ]}
          footer={<p className="text-xs text-mute">{t('estimateNote')}</p>}
        />
      </section>

      <BudgetForm initial={d.budget} />
      <PriceTableForm
        initial={prices.items}
        connections={connections.map((conn) => ({
          id: conn.id,
          label: `${conn.label} (${conn.purpose}, ${conn.role})`,
        }))}
      />
    </>
  );
}
