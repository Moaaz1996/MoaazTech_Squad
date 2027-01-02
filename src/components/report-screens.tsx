'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';
import { Link } from '@/lib/i18n/navigation';
import type { Rows } from '@/lib/rows';

import { api, apiFile } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { MessageText } from './message-text';
import { useNotificationState } from './notification-state';
import { Button, buttonClasses } from './ui/button';
import { PageHeader, SECTION_TITLE } from './ui/card';
import { chipClasses } from './ui/chip';
import { EmptyState } from './ui/empty-state';
import { CHECK, INPUT } from './ui/field';
import { Icon } from './ui/icons';
import { Pagination, type PagingView } from './ui/pagination';
import { useToast, useUndo } from './ui/toast';
import { useAddress } from './ui/use-address';
import { useRows } from './ui/use-rows';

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
  conversations: number;
  /** In the list: suggestions that wait. */
  waiting?: number;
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

type Msg = { kind: 'error' | 'success'; text: string } | null;

/** RULE-194, RULE-195: at most this many reports in one PDF, and in one delete. */
const MAX_EXPORT = 31;
const MAX_DELETE = 50;

interface ReportPage {
  items: ReportView[];
  paging?: PagingView;
}

/**
 * Daily report (US-026, US-027, US-186; FR-025..FR-027, FR-209..FR-211): a list by month with numbered pages and beside it, on a phone
 * one after the other, the open report with its numbered proposals to accept (after editing text and scope), reject, accept all or
 * reject all (RULE-025: first decision wins). "Send today's report now" does not move the schedule (RULE-021). CR-044: one or several
 * reports as a PDF (RULE-194) or to the Trash with Undo (RULE-195). Page and report are in the address.
 */
export function ReportScreen({
  initial,
  rows: initialRows,
  selectedId,
  agents,
  timeZone,
}: {
  initial: ReportPage;
  rows: Rows;
  /** The report of an old link `/reports/<id>`. */
  selectedId: string | null;
  agents: ReportAgent[];
  timeZone: string;
}) {
  const t = useTranslations('reports');
  const tu = useTranslations('ui');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [address, go] = useAddress();
  const [rows, setRows] = useRows('reports', initialRows);
  const [items, setItems] = useState(initial.items);
  const [paging, setPaging] = useState(initial.paging ?? null);
  const [current, setCurrent] = useState<ReportView | null>(null);
  const [linked, setLinked] = useState(selectedId);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [message, setMessage] = useState<Msg>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const { revision } = useNotificationState();
  const seenRevision = useRef(revision);
  const undo = useUndo();
  const toast = useToast();

  // What the person opened; on a wide screen the newest report stands beside the list until then.
  const opened = address.get('report') ?? linked;
  const chosen = opened ?? items[0]?.id ?? null;
  const page = paging?.page ?? 1;
  const intl = intlLocaleOf(locale);
  const stamp = new Intl.DateTimeFormat(intl, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });
  const time = new Intl.DateTimeFormat(intl, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });
  const monthName = new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dayName = new Intl.DateTimeFormat(intl, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const dateOf = (r: ReportView) => new Date(`${r.reportDate}T00:00:00Z`);
  const nameOf = (r: ReportView) =>
    r.kind === 'on_demand'
      ? `${dayName.format(dateOf(r))}, ${time.format(new Date(r.coversTo))}`
      : dayName.format(dateOf(r));

  /** RULE-188: one numbered page. Returns the newest report when it is the first page. */
  const loadPage = useCallback(
    async (to: number, limit: Rows, quiet = false): Promise<string | null> => {
      const res = await api<ReportPage>(locale, `/daily-reports?page=${to}&limit=${limit}`);
      if (!res.ok) {
        if (!quiet) setMessage({ kind: 'error', text: res.problem.title });
        return null;
      }
      setItems(res.data.items);
      setPaging(res.data.paging ?? null);
      const shown = res.data.paging?.page ?? 1;
      go({ page: shown > 1 ? String(shown) : null, rows: null });
      return shown === 1 ? (res.data.items[0]?.id ?? null) : null;
    },
    [go, locale],
  );

  const loadReport = useCallback(
    async (id: string) => {
      const res = await api<ReportView>(locale, `/daily-reports/${id}`);
      return res.ok ? res.data : null;
    },
    [locale],
  );

  /** What is open is not the chosen one any more: on a phone the list again. */
  const close = useCallback(() => {
    setLinked(null);
    go({ report: null });
  }, [go]);

  useEffect(() => {
    if (!chosen) return;
    let mine = true;
    void loadReport(chosen).then((report) => {
      if (!mine) return;
      setCurrent(report);
      // EC-391: a link to a report that is in the Trash or deleted.
      if (!report && opened) {
        setGone(true);
        close();
      }
    });
    return () => {
      mine = false;
    };
  }, [chosen, close, loadReport, opened]);

  // RULE-193: a new report appears by itself (its notification arrives).
  const view = useRef({ page, rows });
  useEffect(() => {
    view.current = { page, rows };
  }, [page, rows]);
  useEffect(() => {
    if (revision === seenRevision.current) return;
    seenRevision.current = revision;
    void loadPage(view.current.page, view.current.rows, true);
  }, [revision, loadPage]);

  function open(id: string) {
    setGone(false);
    setMessage(null);
    go({ report: id });
  }

  async function sendNow() {
    setMessage(null);
    const before = page === 1 ? items[0]?.id : null;
    const res = await api<{ jobId: string }>(locale, '/daily-reports/send-now', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (!res.ok) return setMessage({ kind: 'error', text: res.problem.title });
    setMessage({ kind: 'success', text: t('sendNowStarted') });
    close();
    // The report is written by a background job; the list is read again until it is there.
    for (const wait of [1500, 3000, 5000, 10_000]) {
      await new Promise((r) => setTimeout(r, wait));
      const newest = await loadPage(1, rows, true);
      if (before !== null && newest && newest !== before) return;
    }
  }

  /** RULE-194: one PDF; what was deleted meanwhile is missing in it and is said (EC-392). */
  async function exportPdf(list: string[]) {
    setBusy(true);
    setMessage(null);
    const res = await apiFile(locale, `/daily-reports/export?ids=${list.join(',')}`);
    setBusy(false);
    if (!res.ok)
      return setMessage({
        kind: 'error',
        text: res.problem.code === 'NOT_FOUND' ? t('exportNone') : res.problem.title,
      });
    const url = URL.createObjectURL(res.data.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = res.data.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    const missing = Number(res.data.headers.get('X-Missing-Reports') ?? 0);
    toast(missing > 0 ? t('exportMissing', { count: missing }) : t('exported', { count: list.length }));
  }

  /** RULE-195, RULE-079: to the Trash at once, with Undo. */
  async function remove(list: string[]) {
    setBusy(true);
    setMessage(null);
    const res = await api<{ trashed: string[] }>(locale, '/daily-reports/trash', {
      method: 'POST',
      body: { ids: list },
    });
    setBusy(false);
    if (!res.ok && res.problem.code !== 'NOT_FOUND')
      return setMessage({ kind: 'error', text: res.problem.title });
    setSelected((set) => new Set([...set].filter((id) => !list.includes(id))));
    if (chosen && list.includes(chosen)) {
      setCurrent(null);
      close();
    }
    await loadPage(page, rows);
    if (!res.ok) return setMessage({ kind: 'error', text: t('goneAlready') });
    const { trashed } = res.data;
    undo({
      text: t('deleted', { count: trashed.length }),
      focusId: `${ids}-list`,
      onUndo: async () => {
        const back = await api(locale, '/trash/restore', {
          method: 'POST',
          body: { items: trashed.map((id) => ({ type: 'report', id })) },
        });
        if (back.ok) toast(tu('restored'));
        else toast(back.problem.title, 'error');
        await loadPage(view.current.page, view.current.rows, true);
      },
    });
  }

  const allTicked = items.length > 0 && items.every((r) => selected.has(r.id));
  const tick = (list: ReportView[], on: boolean) =>
    setSelected((set) => {
      const next = new Set(set);
      for (const r of list) {
        if (on) next.add(r.id);
        else next.delete(r.id);
      }
      return next;
    });
  const months = new Map<string, ReportView[]>();
  for (const r of items) {
    const key = r.reportDate.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), r]);
  }
  const shownReport = current && current.id === chosen ? current : null;

  return (
    <div>
      <PageHeader
        title={t('title')}
        subtitle={t('intro')}
        action={
          <button
            type="button"
            onClick={() => void sendNow()}
            className={buttonClasses('primary')}
            data-testid="report-send-now"
          >
            {t('sendNow')}
          </button>
        }
      />
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      {gone ? (
        <div
          role="alert"
          className="mb-4 rounded-control bg-warn-bg p-3 text-sm text-warn"
          data-testid="report-gone"
        >
          {t('gone')}{' '}
          <Link href="/trash" className="font-semibold underline">
            {t('openTrash')}
          </Link>
        </div>
      ) : null}

      <div className="mt-2 grid gap-6 lg:grid-cols-[22rem_1fr]">
        <section aria-labelledby={`${ids}-list`} className={opened ? 'hidden lg:block' : ''}>
          <h2 id={`${ids}-list`} className={SECTION_TITLE}>
            {t('listTitle')}
          </h2>
          {items.length === 0 ? <EmptyState icon="inbox">{t('empty')}</EmptyState> : null}
          {items.length > 0 ? (
            <div
              className="mt-2 flex min-h-9 flex-wrap items-center gap-2 text-sm"
              data-testid="report-selection"
            >
              <label className="me-auto flex items-center gap-2 font-medium">
                <input
                  {...nonCredentialInputProps}
                  type="checkbox"
                  className={CHECK}
                  checked={allTicked}
                  onChange={(e) => tick(items, e.target.checked)}
                />
                {t('selectAll')}
              </label>
              {selected.size > 0 ? (
                <>
                  <Button
                    size="xs"
                    variant="secondary"
                    disabled={busy || selected.size > MAX_EXPORT}
                    onClick={() => void exportPdf([...selected])}
                  >
                    <Icon name="download" size={14} />
                    {t('exportSelected', { count: selected.size })}
                  </Button>
                  <Button
                    size="xs"
                    variant="danger"
                    disabled={busy || selected.size > MAX_DELETE}
                    onClick={() => void remove([...selected])}
                  >
                    <Icon name="trash" size={14} />
                    {t('deleteSelected', { count: selected.size })}
                  </Button>
                </>
              ) : null}
              {selected.size > MAX_EXPORT ? (
                <p role="status" className="w-full text-xs text-mute">
                  {selected.size > MAX_DELETE
                    ? t('tooMany', { max: MAX_DELETE })
                    : t('tooManyExport', { max: MAX_EXPORT })}
                </p>
              ) : null}
            </div>
          ) : null}
          <div data-testid="report-list">
            {[...months].map(([month, list]) => (
              <section key={month} aria-labelledby={`${ids}-${month}`} className="mt-4">
                <h3 id={`${ids}-${month}`} className="text-sm font-semibold text-mute">
                  {monthName.format(new Date(`${month}-01T00:00:00Z`))}
                </h3>
                <ul className="mt-1.5 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-card">
                  {list.map((r) => (
                    <li
                      key={r.id}
                      className={`flex items-center ${chosen === r.id ? 'lg:bg-accent-soft' : ''}`}
                      data-testid="report-entry"
                    >
                      <input
                        {...nonCredentialInputProps}
                        type="checkbox"
                        className={`${CHECK} ms-3`}
                        checked={selected.has(r.id)}
                        aria-label={t('selectItem', { name: nameOf(r) })}
                        onChange={(e) => tick([r], e.target.checked)}
                      />
                      <button
                        type="button"
                        onClick={() => open(r.id)}
                        aria-current={chosen === r.id ? 'true' : undefined}
                        className="min-w-0 flex-1 px-3 py-2.5 text-start text-sm transition-colors hover:bg-surface-2 focus-visible:-outline-offset-2"
                      >
                        <span className="block font-medium">{nameOf(r)}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute">
                          {r.kind === 'on_demand' ? <span>{t('kind_on_demand')} ·</span> : null}
                          <span>{t('conversations', { count: r.conversations })}</span>
                          {r.waiting ? (
                            <span className={chipClasses('warn')}>{t('waiting', { count: r.waiting })}</span>
                          ) : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <Pagination
            paging={paging}
            label={t('pagesLabel')}
            onPage={(to) => void loadPage(to, rows)}
            rows={rows}
            onRows={(next, to) => {
              setRows(next);
              void loadPage(to, next);
            }}
          />
        </section>

        <section aria-live="polite" className={`min-w-0 ${opened ? '' : 'hidden lg:block'}`}>
          {opened ? (
            <Button size="sm" variant="secondary" className="mb-4 lg:hidden" onClick={close}>
              <Icon name="arrowBack" size={16} />
              {t('backToList')}
            </Button>
          ) : null}
          {shownReport ? (
            <ReportDetail
              key={shownReport.id}
              report={shownReport}
              name={nameOf(shownReport)}
              agents={agents}
              formatDate={(iso) => stamp.format(new Date(iso))}
              busy={busy}
              onExport={() => void exportPdf([shownReport.id])}
              onDelete={() => void remove([shownReport.id])}
              onChanged={() => {
                void loadReport(shownReport.id).then((r) => r && setCurrent(r));
                void loadPage(page, rows, true);
              }}
            />
          ) : items.length > 0 ? (
            <p className="text-sm text-mute">{t('selectPrompt')}</p>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function ReportDetail({
  report,
  name,
  agents,
  formatDate,
  busy,
  onExport,
  onDelete,
  onChanged,
}: {
  report: ReportView;
  name: string;
  busy: boolean;
  onExport: () => void;
  onDelete: () => void;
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
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`${ids}-title`} className={SECTION_TITLE}>
            {name}
          </h2>
          <p className="text-xs text-mute">
            {t(`kind_${report.kind}`)}
            {channels ? <> · {t('delivered', { channels })}</> : null}
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={onExport}
            data-testid="report-export"
          >
            <Icon name="download" size={16} />
            {t('export')}
          </Button>
          <Button size="sm" variant="danger" disabled={busy} onClick={onDelete} data-testid="report-delete">
            <Icon name="trash" size={16} />
            {t('delete')}
          </Button>
        </div>
      </div>
      <div
        className="mt-3 rounded-card border border-line bg-surface shadow-card p-4 text-sm"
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
