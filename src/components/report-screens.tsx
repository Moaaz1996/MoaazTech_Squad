'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { MessageText } from './message-text';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { INPUT, INPUT_INLINE } from './ui/field';
import { chipClasses } from './ui/chip';
import { buttonClasses } from './ui/button';
import { PageHeader, SECTION_TITLE } from './ui/card';
import { EmptyState } from './ui/empty-state';

/** API DailyReport and Proposal (openapi.yaml). */
export interface ReportView {
  id: string;
  reportDate: string;
  kind: 'scheduled' | 'on_demand';
  coversFrom: string;
  coversTo: string;
  status: 'generated' | 'sent' | 'partially_sent';
  language: 'ar' | 'en';
  aiUsed: boolean;
  content: string;
  deliveredChannels: ('in_app' | 'email' | 'telegram' | 'teams')[];
  proposals?: ProposalView[];
}

interface ProposalView {
  id: string;
  number: number | null;
  text: string;
  scope: 'shared' | 'agents';
  agentIds: string[];
  flag: 'none' | 'duplicate' | 'conflict';
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  expiresAt: string;
}

export interface ReportAgent {
  id: string;
  nameEn: string;
  nameAr: string;
}

export interface ReportSettingsView {
  enabled: boolean;
  time: string;
  channels: ('in_app' | 'email' | 'telegram' | 'teams')[];
  timeZone: string;
  telegramLinked: boolean;
  teamsLinked: boolean;
}

type Msg = { kind: 'error' | 'success'; text: string } | null;

/**
 * Daily report (US-026, US-027; FR-025..FR-027): the list of reports, one report with its numbered proposals
 * to accept (after editing text and scope), reject, accept all or reject all (RULE-025: first decision wins),
 * "send today's report now" (RULE-021: the schedule does not move) and the report settings (time, channels).
 */
export function ReportScreen({
  initial,
  selectedId,
  agents,
  settings,
}: {
  initial: ReportView[];
  selectedId: string | null;
  agents: ReportAgent[];
  settings: ReportSettingsView;
}) {
  const t = useTranslations('reports');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [items, setItems] = useState(initial);
  const [current, setCurrent] = useState<ReportView | null>(null);
  const [chosen, setChosen] = useState<string | null>(selectedId ?? initial[0]?.id ?? null);
  const [message, setMessage] = useState<Msg>(null);
  const date = new Intl.DateTimeFormat(intlLocaleOf(locale), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: settings.timeZone,
  });

  const loadList = useCallback(async () => {
    const res = await api<{ items: ReportView[] }>(locale, '/daily-reports?limit=30');
    if (res.ok) {
      setItems(res.data.items);
      setChosen((c) => c ?? res.data.items[0]?.id ?? null);
    }
  }, [locale]);

  const loadReport = useCallback(
    (id: string) =>
      api<ReportView>(locale, `/daily-reports/${id}`).then((res) => {
        if (res.ok) setCurrent(res.data);
      }),
    [locale],
  );

  useEffect(() => {
    if (chosen) void loadReport(chosen);
  }, [chosen, loadReport]);

  async function sendNow() {
    setMessage(null);
    const res = await api<{ jobId: string }>(locale, '/daily-reports/send-now', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage({ kind: 'success', text: t('sendNowStarted') });
    setChosen(null);
    setCurrent(null);
    // The report is written by a background job; refresh the list a few times.
    for (const wait of [1500, 3000, 5000]) {
      await new Promise((r) => setTimeout(r, wait));
      await loadList();
    }
  }

  return (
    <div>
      <PageHeader title={t('title')} subtitle={t('intro')} />
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void sendNow()}
          className={buttonClasses('primary')}
          data-testid="report-send-now"
        >
          {t('sendNow')}
        </button>
        <button type="button" onClick={() => void loadList()} className={buttonClasses('secondary')}>
          {t('refresh')}
        </button>
      </div>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <div className="mt-6 grid gap-6 md:grid-cols-[16rem_1fr]">
        <section aria-labelledby={`${ids}-list`}>
          <h2 id={`${ids}-list`} className={SECTION_TITLE}>
            {t('listTitle')}
          </h2>
          {items.length === 0 ? <EmptyState icon="inbox">{t('empty')}</EmptyState> : null}
          <ul className="mt-2 space-y-1" data-testid="report-list">
            {items.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  onClick={() => setChosen(r.id)}
                  aria-current={chosen === r.id ? 'true' : undefined}
                  className={`w-full rounded-control border px-3 py-2 text-start text-sm ${
                    chosen === r.id
                      ? 'border-accent bg-surface-2'
                      : 'border-line bg-surface hover:bg-surface-2'
                  }`}
                >
                  <bdi dir="ltr" className="font-medium">
                    {r.reportDate}
                  </bdi>{' '}
                  · {t(`kind_${r.kind}`)}
                  <span className="block text-xs text-mute">
                    {t(`status_${r.status}`)} · {r.aiUsed ? t('aiUsed') : t('noAi')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-live="polite">
          {current ? (
            <ReportDetail
              report={current}
              agents={agents}
              formatDate={(iso) => date.format(new Date(iso))}
              onChanged={() => void loadReport(current.id)}
            />
          ) : (
            <p className="text-sm text-mute">{t('selectPrompt')}</p>
          )}
        </section>
      </div>

      <ReportSettingsForm initial={settings} />
    </div>
  );
}

function ReportDetail({
  report,
  agents,
  formatDate,
  onChanged,
}: {
  report: ReportView;
  agents: ReportAgent[];
  formatDate: (iso: string) => string;
  onChanged: () => void;
}) {
  const t = useTranslations('reports');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [message, setMessage] = useState<Msg>(null);
  const [conflict, setConflict] = useState(false);
  const proposals = report.proposals ?? [];
  const pending = proposals.filter((p) => p.status === 'pending');

  async function decide(id: string, body: Record<string, unknown>) {
    setMessage(null);
    setConflict(false);
    const res = await api(locale, `/kb/proposals/${id}/decision`, { method: 'POST', body });
    if (res.ok) {
      setMessage({ kind: 'success', text: body.decision === 'reject' ? t('rejectedMsg') : t('acceptedMsg') });
      onChanged();
      return true;
    }
    if (res.problem.code === 'KB_DUPLICATE_OR_CONFLICT') {
      setConflict(true);
      setMessage({ kind: 'error', text: t('conflictMsg') });
    } else setMessage({ kind: 'error', text: res.problem.title });
    return false;
  }

  async function bulk(decision: 'accept_all' | 'reject_all') {
    setMessage(null);
    const res = await api<{ decided: string[]; alreadyDecided: string[]; needsResolution: string[] }>(
      locale,
      '/kb/proposals/bulk-decision',
      { method: 'POST', body: { decision, dailyReportId: report.id } },
    );
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setConflict(res.data.needsResolution.length > 0);
    setMessage({
      kind: 'success',
      text: t('bulkDone', {
        decided: res.data.decided.length,
        skipped: res.data.alreadyDecided.length,
        review: res.data.needsResolution.length,
      }),
    });
    onChanged();
  }

  const channels = report.deliveredChannels.map((c) => t(`channel_${c}`)).join(', ');
  return (
    <article aria-labelledby={`${ids}-title`} data-testid="report-detail">
      <h2 id={`${ids}-title`} className="sr-only">
        {report.reportDate}
      </h2>
      <p className="text-xs text-mute">
        {t(`kind_${report.kind}`)} · {t(`status_${report.status}`)} · {t('delivered', { channels })}
      </p>
      <div
        className="mt-2 rounded-card border border-line bg-surface shadow-card p-4 text-sm"
        lang={report.language}
        data-testid="report-content"
      >
        <MessageText text={report.content} uiLanguage={report.language} />
      </div>

      <section aria-labelledby={`${ids}-proposals`} className="mt-6">
        <h3 id={`${ids}-proposals`} className="text-lg font-semibold">
          {t('proposalsTitle')}
        </h3>
        {proposals.length === 0 ? <p className="mt-1 text-sm text-mute">{t('proposalsEmpty')}</p> : null}
        {pending.length > 1 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void bulk('accept_all')}
              className="rounded-control border border-accent px-3 py-1 font-medium text-accent"
            >
              {t('acceptAll')}
            </button>
            <button
              type="button"
              onClick={() => void bulk('reject_all')}
              className={buttonClasses('secondary', 'xs')}
              data-testid="reject-all"
            >
              {t('rejectAll')}
            </button>
          </div>
        ) : null}
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        {conflict ? (
          <p className="mt-1 text-sm">
            <Link href="/knowledge/suggestions" className="text-accent underline">
              {t('openKb')}
            </Link>
          </p>
        ) : null}
        <ol className="mt-2 space-y-2" data-testid="report-proposals">
          {proposals.map((p) => (
            <ProposalItem
              key={p.id}
              proposal={p}
              agents={agents}
              expires={formatDate(p.expiresAt)}
              onDecide={decide}
            />
          ))}
        </ol>
      </section>
    </article>
  );
}

function ProposalItem({
  proposal: p,
  agents,
  expires,
  onDecide,
}: {
  proposal: ProposalView;
  agents: ReportAgent[];
  expires: string;
  onDecide: (id: string, body: Record<string, unknown>) => Promise<boolean>;
}) {
  const t = useTranslations('reports');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.text);
  const [scope, setScope] = useState<'shared' | 'agents'>(p.scope);
  const [chosen, setChosen] = useState<string[]>(p.agentIds);
  const name = (a: ReportAgent) => (locale === 'ar' ? a.nameAr : a.nameEn);

  return (
    <li
      className="rounded-card border border-line bg-surface shadow-card p-3 text-sm"
      data-testid={`proposal-${p.number ?? 0}`}
    >
      <p className="text-xs text-mute">
        <span className="font-semibold">{p.number}.</span> {t(`pstatus_${p.status}`)}
        {p.status === 'pending' ? ` · ${t('expires', { date: expires })}` : ''}
        {p.flag !== 'none' ? (
          <span className={`ms-2 ${chipClasses('warn')}`}>{t(`flag_${p.flag}`)}</span>
        ) : null}
      </p>
      {editing ? (
        <form
          {...nonCredentialFormProps}
          className="mt-2"
          onSubmit={(e) => {
            e.preventDefault();
            void onDecide(p.id, {
              decision: 'accept',
              editedText: text.trim(),
              scope,
              ...(scope === 'agents' ? { agentIds: chosen } : {}),
            }).then((ok) => ok && setEditing(false));
          }}
        >
          <label htmlFor={`${ids}-text`} className="block font-medium">
            {t('textLabel')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id={`${ids}-text`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={3}
            dir="auto"
            maxLength={8000}
            className={`mt-1 ${INPUT}`}
          />
          <fieldset className="mt-2">
            <legend className="font-medium">{t('scopeLabel')}</legend>
            <div className="mt-1 flex flex-wrap gap-3">
              {(['shared', 'agents'] as const).map((s) => (
                <label key={s} className="flex items-center gap-1">
                  <input
                    {...nonCredentialInputProps}
                    type="radio"
                    name={`${ids}-scope`}
                    value={s}
                    checked={scope === s}
                    onChange={() => setScope(s)}
                  />
                  {s === 'shared' ? t('scopeShared') : t('scopeAgents')}
                </label>
              ))}
            </div>
          </fieldset>
          {scope === 'agents' ? (
            <fieldset className="mt-2">
              <legend className="font-medium">{t('agentsLabel')}</legend>
              <div className="mt-1 flex flex-wrap gap-3">
                {agents.map((a) => (
                  <label key={a.id} className="flex items-center gap-1">
                    <input
                      {...nonCredentialInputProps}
                      type="checkbox"
                      checked={chosen.includes(a.id)}
                      onChange={(e) =>
                        setChosen((list) =>
                          e.target.checked ? [...list, a.id] : list.filter((x) => x !== a.id),
                        )
                      }
                    />
                    {name(a)}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={!text.trim() || (scope === 'agents' && chosen.length === 0)}
              className={`disabled:opacity-60 ${buttonClasses('primary', 'xs')}`}
            >
              {t('acceptEdited')}
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className={buttonClasses('secondary', 'xs')}
            >
              {t('cancel')}
            </button>
          </div>
        </form>
      ) : (
        <p className="mt-1 whitespace-pre-wrap break-words" dir="auto">
          {p.text}
        </p>
      )}
      {p.status === 'pending' && !editing ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void onDecide(p.id, { decision: 'accept' })}
            className={buttonClasses('primary', 'xs')}
          >
            {t('accept')}
          </button>
          <button type="button" onClick={() => setEditing(true)} className={buttonClasses('secondary', 'xs')}>
            {t('edit')}
          </button>
          <button
            type="button"
            onClick={() => void onDecide(p.id, { decision: 'reject' })}
            className={buttonClasses('secondary', 'xs')}
          >
            {t('reject')}
          </button>
        </div>
      ) : null}
    </li>
  );
}

/** FR-027: report time, on/off and channels (API-010 `dailyReport`; kept in step with the preferences). */
function ReportSettingsForm({ initial }: { initial: ReportSettingsView }) {
  const t = useTranslations('reports');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [message, setMessage] = useState<Msg>(null);

  return (
    <form
      {...nonCredentialFormProps}
      className="mt-10 max-w-xl"
      aria-labelledby={`${ids}-settings`}
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        // DEF-018: the e-mail channel box is named "inbox" so browsers never take it for an e-mail address field.
        const channels = [
          'in_app',
          ...(['email', 'telegram', 'teams'] as const).filter(
            (c) => form.get(c === 'email' ? 'inbox' : c) === 'on',
          ),
        ];
        const res = await api(locale, '/settings', {
          method: 'PATCH',
          body: {
            dailyReport: { enabled: form.get('enabled') === 'on', time: String(form.get('time')), channels },
          },
        });
        setMessage(
          res.ok ? { kind: 'success', text: t('saved') } : { kind: 'error', text: res.problem.title },
        );
      }}
      data-testid="report-settings"
    >
      <h2 id={`${ids}-settings`} className="text-xl font-bold">
        {t('settingsTitle')}
      </h2>
      <label className="mt-3 flex items-center gap-2 text-sm">
        <input {...nonCredentialInputProps} type="checkbox" name="enabled" defaultChecked={initial.enabled} />{' '}
        {t('enabled')}
      </label>
      <label htmlFor={`${ids}-time`} className="mt-3 block text-sm font-medium">
        {t('time')}
      </label>
      <input
        {...nonCredentialInputProps}
        id={`${ids}-time`}
        name="time"
        type="time"
        required
        defaultValue={initial.time}
        aria-describedby={`${ids}-time-hint`}
        className={`mt-1 ${INPUT_INLINE}`}
      />
      <p id={`${ids}-time-hint`} className="mt-1 text-xs text-mute">
        {t('timeHint', { zone: initial.timeZone })}
      </p>
      <fieldset className="mt-3">
        <legend className="text-sm font-medium">{t('channels')}</legend>
        <p className="mt-1 text-sm">{t('inAppAlways')}</p>
        <label className="mt-1 flex items-center gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            type="checkbox"
            name="inbox"
            defaultChecked={initial.channels.includes('email')}
          />{' '}
          {t('email')}
        </label>
        <label className="mt-1 flex items-center gap-2 text-sm">
          <input
            {...nonCredentialInputProps}
            type="checkbox"
            name="telegram"
            disabled={!initial.telegramLinked}
            defaultChecked={initial.channels.includes('telegram')}
            aria-describedby={initial.telegramLinked ? undefined : `${ids}-tg`}
          />{' '}
          {t('telegram')}
        </label>
        {initial.telegramLinked ? null : (
          <p id={`${ids}-tg`} className="text-xs text-mute">
            {t('telegramNotLinked')}
          </p>
        )}
        {initial.teamsLinked ? (
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              {...nonCredentialInputProps}
              type="checkbox"
              name="teams"
              defaultChecked={initial.channels.includes('teams')}
            />{' '}
            {t('teams')}
          </label>
        ) : null}
      </fieldset>
      <button type="submit" className={`mt-4 ${buttonClasses('primary')}`}>
        {t('saveSettings')}
      </button>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
    </form>
  );
}
