import { getTranslations, setRequestLocale } from 'next-intl/server';

import { container } from '@/app/_server/container';
import { currentUser } from '@/app/_server/session';
import { BudgetForm, PriceTableForm } from '@/components/usage-forms';
import { intlLocaleOf, isLocale, type Locale } from '@/lib/i18n/config';
import { usageQuerySchema } from '@/modules/usage';
import { nonCredentialFormProps, nonCredentialInputProps } from '@/components/form-fields';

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
  const [d, prices, connections] = await Promise.all([
    c.usageStats.dashboard(user.accountId, month),
    c.usageStats.prices(user.accountId),
    c.ai.list(user.accountId),
  ]);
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
  const cell = 'px-2 py-2 text-start';

  return (
    <>
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <form {...nonCredentialFormProps} method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium">
          {t('month')}
          <input
            {...nonCredentialInputProps}
            type="month"
            name="month"
            defaultValue={d.month}
            dir="ltr"
            className="mt-1 block rounded-md border border-slate-300 px-3 py-2"
          />
        </label>
        <button
          type="submit"
          className="rounded-md border border-slate-300 bg-surface px-4 py-2 hover:bg-slate-50"
        >
          {t('show')}
        </button>
        <p className="text-sm text-slate-700">{t('zoneNote', { zone: d.timeZone })}</p>
      </form>

      <section
        aria-labelledby="meter-title"
        className="mt-6 rounded-lg border border-slate-200 bg-surface p-4"
      >
        <h2 id="meter-title" className="text-lg font-semibold">
          {t('meterTitle')}
        </h2>
        <p className="mt-2 text-2xl font-bold" data-testid="usage-spent">
          <bdi dir="ltr">{usd(d.spentMicrosUsd)}</bdi>
        </p>
        <p className="mt-1 text-sm text-slate-700" data-testid="usage-budget">
          {budgetLine}
          {percent !== null ? ` · ${numbers.format(percent)} %` : ''}
        </p>
        {percent !== null ? (
          <div
            className="mt-3 h-3 w-full max-w-md overflow-hidden rounded bg-slate-200"
            role="meter"
            aria-label={t('meterTitle')}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, percent)}
          >
            <div
              className={`h-full ${percent >= 100 ? 'bg-red-700' : percent >= 80 ? 'bg-amber-600' : 'bg-brand-700'}`}
              style={{ width: `${Math.min(100, percent)}%` }}
            />
          </div>
        ) : null}
        {d.hardStopActive ? (
          <p className="mt-3 rounded-md bg-red-50 p-3 text-sm text-err" role="status">
            {t('hardStopActive')}
          </p>
        ) : null}
        <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-slate-700">{t('tokensIn')}</dt>
            <dd className="font-semibold">{numbers.format(d.tokensIn)}</dd>
          </div>
          <div>
            <dt className="text-slate-700">{t('tokensOut')}</dt>
            <dd className="font-semibold">{numbers.format(d.tokensOut)}</dd>
          </div>
          <div>
            <dt className="text-slate-700">{t('audioMinutes')}</dt>
            <dd className="font-semibold">{minutes(d.audioSeconds)}</dd>
          </div>
          <div>
            <dt className="text-slate-700">{t('searchCalls')}</dt>
            <dd className="font-semibold">{numbers.format(d.searchCallsUsed)}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="quality-title" className="mt-6">
        <h2 id="quality-title" className="text-lg font-semibold">
          {t('qualityTitle')}
        </h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="rounded-lg border border-slate-200 bg-surface p-3">
            <dt className="text-slate-700">{t('kbPromoted')}</dt>
            <dd className="text-xl font-bold" data-testid="usage-kb-promoted">
              {numbers.format(d.kbItemsPromoted)}
            </dd>
          </div>
          {d.daysUsedPerWeek.map((w) => (
            <div key={w.weekStart} className="rounded-lg border border-slate-200 bg-surface p-3">
              <dt className="text-slate-700">
                {t('weekOf')} <bdi dir="ltr">{w.weekStart}</bdi>
              </dt>
              <dd className="text-xl font-bold" data-testid={`usage-week-${w.weekStart}`}>
                {t('daysUsed', { days: w.days })}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-sm" data-testid="usage-agents">
            <caption className="sr-only">{t('perAgent')}</caption>
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className={cell}>
                  {t('agent')}
                </th>
                <th scope="col" className={cell}>
                  {t('messages')}
                </th>
                <th scope="col" className={cell}>
                  {t('ratingsGood')}
                </th>
                <th scope="col" className={cell}>
                  {t('ratingsCorrected')}
                </th>
                <th scope="col" className={cell}>
                  {t('tokens')}
                </th>
                <th scope="col" className={cell}>
                  {t('cost')}
                </th>
              </tr>
            </thead>
            <tbody>
              {d.agents.length === 0 ? (
                <tr>
                  <td colSpan={6} className={cell}>
                    {t('nothingYet')}
                  </td>
                </tr>
              ) : (
                d.agents.map((a) => (
                  <tr key={a.agentId} className="border-b border-slate-100">
                    <th scope="row" className={`${cell} font-medium`}>
                      <bdi>{name(a)}</bdi>
                    </th>
                    <td className={cell}>{numbers.format(a.messages)}</td>
                    <td className={cell}>{numbers.format(a.ratingsGood)}</td>
                    <td className={cell}>{numbers.format(a.ratingsCorrected)}</td>
                    <td className={cell}>{numbers.format(a.tokensIn + a.tokensOut)}</td>
                    <td className={cell}>
                      <bdi dir="ltr">{usd(a.spentMicrosUsd)}</bdi>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="models-title" className="mt-6">
        <h2 id="models-title" className="text-lg font-semibold">
          {t('perModel')}
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full text-sm" data-testid="usage-models">
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className={cell}>
                  {t('model')}
                </th>
                <th scope="col" className={cell}>
                  {t('tokensIn')}
                </th>
                <th scope="col" className={cell}>
                  {t('tokensOut')}
                </th>
                <th scope="col" className={cell}>
                  {t('audioMinutes')}
                </th>
                <th scope="col" className={cell}>
                  {t('cost')}
                </th>
              </tr>
            </thead>
            <tbody>
              {d.perModel.length === 0 ? (
                <tr>
                  <td colSpan={5} className={cell}>
                    {t('nothingYet')}
                  </td>
                </tr>
              ) : (
                d.perModel.map((m) => (
                  <tr key={m.modelId} className="border-b border-slate-100">
                    <th scope="row" className={`${cell} font-mono font-normal`}>
                      <bdi dir="ltr">{m.modelId}</bdi>
                    </th>
                    <td className={cell}>{numbers.format(m.tokensIn)}</td>
                    <td className={cell}>{numbers.format(m.tokensOut)}</td>
                    <td className={cell}>{minutes(m.audioSeconds)}</td>
                    <td className={cell}>
                      <bdi dir="ltr">{usd(m.spentMicrosUsd)}</bdi>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="days-title" className="mt-6">
        <h2 id="days-title" className="text-lg font-semibold">
          {t('perDay')}
        </h2>
        <div className="mt-3 overflow-x-auto">
          <table className="min-w-full text-sm" data-testid="usage-days">
            <thead>
              <tr className="border-b border-slate-200">
                <th scope="col" className={cell}>
                  {t('day')}
                </th>
                <th scope="col" className={cell}>
                  {t('tokens')}
                </th>
                <th scope="col" className={cell}>
                  {t('audioMinutes')}
                </th>
                <th scope="col" className={cell}>
                  {t('cost')}
                </th>
              </tr>
            </thead>
            <tbody>
              {d.perDay.length === 0 ? (
                <tr>
                  <td colSpan={4} className={cell}>
                    {t('nothingYet')}
                  </td>
                </tr>
              ) : (
                d.perDay.map((day) => (
                  <tr key={day.date} className="border-b border-slate-100">
                    <th scope="row" className={`${cell} font-normal`}>
                      <bdi dir="ltr">{day.date}</bdi>
                    </th>
                    <td className={cell}>{numbers.format(day.tokensIn + day.tokensOut)}</td>
                    <td className={cell}>{minutes(day.audioSeconds)}</td>
                    <td className={cell}>
                      <bdi dir="ltr">{usd(day.spentMicrosUsd)}</bdi>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-700">{t('estimateNote')}</p>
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
