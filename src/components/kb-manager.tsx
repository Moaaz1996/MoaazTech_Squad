'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { AccessPicker, accessBody, accessComplete } from './access-picker';
import { api } from './api-client';
import type { KnowledgeAccessView } from './file-upload';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';

export interface KbAgentChoice {
  id: string;
  nameEn: string;
  nameAr: string;
}

interface KbItemView {
  id: string;
  title: string | null;
  body: string;
  scope: 'shared' | 'agents';
  agentIds: string[];
  sourceType: string;
  sourceRef: string | null;
  /** CR-009 (RULE-076, D-5): the knowledge file the item was taken from; its access follows that file. */
  sourceDocumentId?: string | null;
  validUntil: string | null;
  stale: boolean;
}

interface Candidate {
  kbItemId: string;
  flag: 'duplicate' | 'conflict';
  excerpt: string;
}

interface ProposalView {
  id: string;
  kind: 'kb_item' | 'instruction_change';
  text: string;
  scope: 'shared' | 'agents';
  agentIds: string[];
  targetAgentId: string | null;
  flag: 'none' | 'duplicate' | 'conflict';
  /** The item a duplicate or conflict was compared with (API-057); its text is read with API-053. */
  relatedKbItemId?: string | null;
  origin: string;
  expiresAt: string;
}

/** CR-009 (US-062, TD-068): an in-chat question quotes the item it repeats or contradicts. */
function isChatQuestion(p: ProposalView): boolean {
  return p.origin === 'chat' && p.flag !== 'none';
}

interface TrashView {
  type: string;
  id: string;
  title: string;
  purgeAt: string;
}

type Pending =
  | { kind: 'create'; body: Record<string, unknown>; candidates: Candidate[] }
  | { kind: 'proposal'; id: string; candidates: Candidate[] };

/**
 * Knowledge → Knowledge items and Suggestions (US-022, US-025, US-048, US-058, US-059; FR-020, FR-023, FR-024,
 * FR-095, FR-096): search, access, validity, duplicates and conflicts (RULE-020: nothing is stored until the
 * owner chooses), suggestions to accept or reject (RULE-016, RULE-048) and the items' Trash (RULE-064). An item
 * taken from a knowledge file shows its file and follows the file's agents (RULE-076); other items keep their
 * own access, edited with the same picker (RULE-017).
 */
const QUESTION_CHOICE_KEY = {
  keep_old: 'keepOld',
  use_new: 'useNew',
  keep_both: 'questionKeepBoth',
} as const;

export function KbManager({ agents, tab }: { agents: KbAgentChoice[]; tab: 'items' | 'suggestions' }) {
  const t = useTranslations('kb');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const ids = useId();
  const [items, setItems] = useState<KbItemView[]>([]);
  const [proposals, setProposals] = useState<ProposalView[]>([]);
  /** Text of the compared item per id (null: no longer in the knowledge base, e.g. moved to the Trash). */
  const [existing, setExisting] = useState<Record<string, string | null>>({});
  const [trash, setTrash] = useState<TrashView[]>([]);
  const [filters, setFilters] = useState({ q: '', scope: '', stale: false });
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [access, setAccess] = useState<KnowledgeAccessView>({ scope: 'shared' });
  const [editing, setEditing] = useState<{ id: string; access: KnowledgeAccessView | null } | null>(null);
  const ta = useTranslations('access');
  const dialog = useRef<HTMLDialogElement>(null);
  const form = useRef<HTMLFormElement>(null);

  const agentName = (id: string | null) => {
    const a = agents.find((x) => x.id === id);
    return a ? (locale === 'ar' ? a.nameAr : a.nameEn) : '';
  };

  const load = useCallback(() => {
    const params = new URLSearchParams({ limit: '100' });
    if (filters.q) params.set('q', filters.q);
    if (filters.scope) params.set('scope', filters.scope);
    if (filters.stale) params.set('stale', 'true');
    return Promise.all([
      api<{ items: KbItemView[] }>(locale, `/kb/items?${params.toString()}`),
      api<{ items: ProposalView[] }>(locale, '/kb/proposals?status=pending&limit=100'),
      api<{ items: TrashView[] }>(locale, '/trash?limit=100'),
    ]).then(async ([list, inbox, bin]) => {
      if (list.ok) setItems(list.data.items);
      if (inbox.ok) setProposals(inbox.data.items);
      if (bin.ok) setTrash(bin.data.items.filter((x) => x.type === 'kb_item'));
      if (!inbox.ok) return;
      // TD-068: read each compared item once (API-053), so a chat question shows both texts.
      const related = [
        ...new Set(
          inbox.data.items.flatMap((p) =>
            isChatQuestion(p) && p.relatedKbItemId ? [p.relatedKbItemId] : [],
          ),
        ),
      ];
      const texts = await Promise.all(
        related.map(async (id) => {
          const res = await api<KbItemView>(locale, `/kb/items/${id}`);
          return [id, res.ok ? res.data.body : null] as const;
        }),
      );
      setExisting(Object.fromEntries(texts));
    });
  }, [filters, locale]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (pending) dialog.current?.showModal();
    else dialog.current?.close();
  }, [pending]);

  async function create(body: Record<string, unknown>) {
    const res = await api<KbItemView>(locale, '/kb/items', {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (res.ok) {
      setPending(null);
      setMessage({ kind: 'success', text: res.status === 204 ? t('discarded') : t('added') });
      if (res.status !== 204) form.current?.reset();
      setAccess({ scope: 'shared' });
      await load();
      return;
    }
    const problem = res.problem;
    if (problem.code === 'KB_DUPLICATE_OR_CONFLICT' && problem.candidates) {
      setPending({ kind: 'create', body, candidates: problem.candidates });
      return;
    }
    setMessage({ kind: 'error', text: problem.title });
  }

  async function decide(id: string, body: Record<string, unknown>) {
    const res = await api<ProposalView>(locale, `/kb/proposals/${id}/decision`, { method: 'POST', body });
    if (res.ok) {
      setPending(null);
      setMessage({
        kind: 'success',
        text: body.decision === 'reject' ? t('proposalRejected') : t('proposalAccepted'),
      });
      await load();
      return;
    }
    const problem = res.problem;
    if (problem.code === 'KB_DUPLICATE_OR_CONFLICT' && problem.candidates) {
      setPending({ kind: 'proposal', id, candidates: problem.candidates });
      return;
    }
    setMessage({ kind: 'error', text: problem.title });
  }

  /** CR-009 (API-112, RULE-078): an in-chat question answered on the Suggestions tab. */
  async function answer(id: string, choice: 'keep_old' | 'use_new' | 'keep_both') {
    const res = await api<ProposalView>(locale, `/kb/proposals/${id}/answer`, {
      method: 'POST',
      body: { choice },
    });
    setMessage(
      res.ok
        ? { kind: 'success', text: choice === 'keep_old' ? t('proposalRejected') : t('proposalAccepted') }
        : { kind: 'error', text: res.problem.title },
    );
    await load();
  }

  function resolve(action: 'keep_both' | 'replace' | 'discard') {
    if (!pending) return;
    const target = pending.candidates[0]?.kbItemId;
    const resolution = action === 'replace' ? { action, replaceItemId: target } : { action };
    if (pending.kind === 'create') void create({ ...pending.body, resolution });
    else void decide(pending.id, { decision: 'accept', conflictResolution: resolution });
  }

  async function remove(id: string) {
    if (!window.confirm(t('deleteConfirm'))) return;
    const res = await api(locale, `/kb/items/${id}`, { method: 'DELETE' });
    setMessage(res.ok ? { kind: 'success', text: t('deleted') } : { kind: 'error', text: res.problem.title });
    await load();
  }

  async function restore(id: string) {
    const res = await api(locale, `/trash/kb_item/${id}/restore`, { method: 'POST' });
    setMessage(
      res.ok ? { kind: 'success', text: t('restored') } : { kind: 'error', text: res.problem.title },
    );
    await load();
  }

  async function saveEdit(id: string, data: FormData) {
    const validUntil = String(data.get('validUntil') ?? '');
    const itemAccess = editing?.id === id ? editing.access : null;
    if (itemAccess && !accessComplete(itemAccess)) {
      setMessage({ kind: 'error', text: ta('chooseAgent') });
      return;
    }
    const res = await api<KbItemView>(locale, `/kb/items/${id}`, {
      method: 'PATCH',
      body: {
        body: String(data.get('body') ?? ''),
        validUntil: validUntil || null,
        // RULE-017: only items not taken from a file have their own access (RULE-076, D-5).
        ...(itemAccess ? accessBody(itemAccess) : {}),
      },
    });
    if (res.ok) {
      setEditing(null);
      await load();
    } else setMessage({ kind: 'error', text: res.problem.title });
  }

  return (
    <section aria-labelledby={`${ids}-tab`}>
      <h2 id={`${ids}-tab`} className="sr-only">
        {tab === 'items' ? t('itemsTitle') : t('proposalsTitle')}
      </h2>
      <p className="text-sm text-slate-700">{tab === 'items' ? t('intro') : t('proposalsIntro')}</p>

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      {tab === 'items' ? (
        <form
          {...nonCredentialFormProps}
          ref={form}
          className="mt-4 rounded-lg border border-slate-200 bg-white p-4"
          aria-labelledby={`${ids}-add`}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            if (!accessComplete(access)) {
              setMessage({ kind: 'error', text: ta('chooseAgent') });
              return;
            }
            const body: Record<string, unknown> = {
              body: String(data.get('body') ?? ''),
              ...accessBody(access),
            };
            const title = String(data.get('title') ?? '').trim();
            const validUntil = String(data.get('validUntil') ?? '');
            const sourceRef = String(data.get('sourceRef') ?? '').trim();
            if (title) body.title = title;
            if (validUntil) body.validUntil = validUntil;
            if (sourceRef) body.sourceRef = sourceRef;
            void create(body);
          }}
        >
          <h3 id={`${ids}-add`} className="text-lg font-semibold">
            {t('addTitle')}
          </h3>
          <label htmlFor={`${ids}-title`} className="mt-2 block text-sm font-medium">
            {t('titleLabel')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-title`}
            name="title"
            maxLength={200}
            dir="auto"
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
          />
          <label htmlFor={`${ids}-body`} className="mt-2 block text-sm font-medium">
            {t('bodyLabel')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id={`${ids}-body`}
            name="body"
            required
            rows={3}
            maxLength={8000}
            dir="auto"
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
            data-testid="kb-body"
          />
          <div className="mt-2 flex flex-wrap gap-4">
            <div>
              <label htmlFor={`${ids}-valid`} className="block text-sm font-medium">
                {t('validUntilLabel')}
              </label>
              <input
                {...nonCredentialInputProps}
                id={`${ids}-valid`}
                name="validUntil"
                type="date"
                className="mt-1 rounded-md border border-slate-300 px-3 py-2"
              />
            </div>
            <div className="min-w-0 flex-1">
              <label htmlFor={`${ids}-source`} className="block text-sm font-medium">
                {t('sourceLabel')}
              </label>
              <input
                {...nonCredentialInputProps}
                id={`${ids}-source`}
                name="sourceRef"
                maxLength={500}
                dir="auto"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
              />
            </div>
          </div>
          <AccessPicker agents={agents} value={access} onChange={setAccess} testId="item-access" />
          <button
            type="submit"
            className="mt-3 rounded-md bg-brand-700 px-4 py-2 font-semibold text-white hover:bg-brand-600"
          >
            {t('add')}
          </button>
        </form>
      ) : null}

      {tab === 'suggestions' ? (
        <section id="proposals" aria-labelledby={`${ids}-proposals`} className="mt-4">
          <h3 id={`${ids}-proposals`} className="text-lg font-semibold">
            {t('proposalsTitle')}
          </h3>
          {proposals.length === 0 ? (
            <p className="mt-1 text-sm text-slate-700">{t('proposalsEmpty')}</p>
          ) : null}
          <ul className="mt-2 space-y-2" data-testid="proposals">
            {proposals.map((p) => (
              <li key={p.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                <p className="text-xs text-slate-700">
                  {t(`proposalKind_${p.kind}`)} · {t(`origin_${p.origin}`)}
                  {p.targetAgentId ? ` · ${agentName(p.targetAgentId)}` : ''}
                  {p.flag !== 'none' ? (
                    <span className="ms-2 rounded bg-amber-100 px-1 font-medium text-amber-950">
                      {t(`flag_${p.flag}`)}
                    </span>
                  ) : null}
                </p>
                {isChatQuestion(p) ? (
                  <>
                    {!p.relatedKbItemId || p.relatedKbItemId in existing ? (
                      <p
                        className="mt-1 whitespace-pre-wrap break-words text-slate-800"
                        dir="auto"
                        data-testid="question-existing"
                      >
                        {p.relatedKbItemId && typeof existing[p.relatedKbItemId] === 'string'
                          ? t('questionExisting', { existing: existing[p.relatedKbItemId] ?? '' })
                          : t('questionExistingGone')}
                      </p>
                    ) : null}
                    <p className="mt-1 whitespace-pre-wrap break-words" dir="auto" data-testid="question-new">
                      {t('questionYouSaid', { new: p.text })}
                    </p>
                  </>
                ) : (
                  <p className="mt-1 whitespace-pre-wrap break-words" dir="auto">
                    {p.text}
                  </p>
                )}
                {isChatQuestion(p) ? (
                  <div className="mt-2 flex flex-wrap gap-2" data-testid="question-choices">
                    {(['keep_old', 'use_new', 'keep_both'] as const).map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        onClick={() => void answer(p.id, choice)}
                        className={
                          choice === 'use_new'
                            ? 'rounded-md bg-brand-700 px-3 py-1 font-semibold text-white'
                            : 'rounded-md border border-slate-300 px-3 py-1'
                        }
                      >
                        {t(QUESTION_CHOICE_KEY[choice])}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void decide(p.id, { decision: 'accept' })}
                      className="rounded-md bg-brand-700 px-3 py-1 font-semibold text-white"
                    >
                      {t('accept')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void decide(p.id, { decision: 'reject' })}
                      className="rounded-md border border-slate-300 px-3 py-1"
                    >
                      {t('reject')}
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'items' ? (
        <section aria-labelledby={`${ids}-items`} className="mt-6">
          <h3 id={`${ids}-items`} className="text-lg font-semibold">
            {t('itemsTitle')}
          </h3>
          <form
            {...nonCredentialFormProps}
            role="search"
            className="mt-2 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              setFilters({
                q: String(data.get('q') ?? '').trim(),
                scope: String(data.get('scope') ?? ''),
                stale: data.get('stale') === 'on',
              });
            }}
          >
            <div className="min-w-0 flex-1">
              <label htmlFor={`${ids}-q`} className="block text-sm font-medium">
                {t('searchLabel')}
              </label>
              <input
                {...nonCredentialInputProps}
                id={`${ids}-q`}
                name="q"
                type="search"
                maxLength={200}
                dir="auto"
                className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor={`${ids}-fscope`} className="block text-sm font-medium">
                {t('scopeLabel')}
              </label>
              <select
                {...nonCredentialInputProps}
                id={`${ids}-fscope`}
                name="scope"
                className="mt-1 rounded-md border border-slate-300 px-3 py-2"
              >
                <option value="">{t('scopeAll')}</option>
                <option value="shared">{t('scopeShared')}</option>
                <option value="agents">{t('scopeAgents')}</option>
              </select>
            </div>
            <label className="flex items-center gap-1 pb-2 text-sm">
              <input {...nonCredentialInputProps} type="checkbox" name="stale" /> {t('staleOnly')}
            </label>
            <button
              type="submit"
              className="rounded-md border border-slate-300 bg-white px-4 py-2 font-medium"
            >
              {t('searchButton')}
            </button>
          </form>
          {items.length === 0 ? <p className="mt-2 text-sm text-slate-700">{t('empty')}</p> : null}
          <ul className="mt-2 space-y-2" data-testid="kb-items">
            {items.map((item) => (
              <li key={item.id} className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
                {editing?.id === item.id ? (
                  <form
                    {...nonCredentialFormProps}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveEdit(item.id, new FormData(e.currentTarget));
                    }}
                  >
                    <label htmlFor={`edit-${item.id}`} className="block font-medium">
                      {t('bodyLabel')}
                    </label>
                    <textarea
                      {...nonCredentialInputProps}
                      id={`edit-${item.id}`}
                      name="body"
                      defaultValue={item.body}
                      rows={3}
                      dir="auto"
                      className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2"
                    />
                    <label htmlFor={`edit-valid-${item.id}`} className="mt-2 block font-medium">
                      {t('validUntilLabel')}
                    </label>
                    <input
                      {...nonCredentialInputProps}
                      id={`edit-valid-${item.id}`}
                      name="validUntil"
                      type="date"
                      defaultValue={item.validUntil ?? ''}
                      className="mt-1 rounded-md border border-slate-300 px-3 py-2"
                    />
                    {editing.access ? (
                      <AccessPicker
                        agents={agents}
                        value={editing.access}
                        onChange={(value) => setEditing({ id: item.id, access: value })}
                        testId="edit-item-access"
                      />
                    ) : (
                      <p className="mt-2 text-xs text-slate-700">{t('accessFollowsFile')}</p>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button
                        type="submit"
                        className="rounded-md bg-brand-700 px-3 py-1 font-semibold text-white"
                      >
                        {t('save')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className="rounded-md border border-slate-300 px-3 py-1"
                      >
                        {t('cancel')}
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    {item.title ? (
                      <p className="font-semibold" dir="auto">
                        {item.title}
                      </p>
                    ) : null}
                    <p className="whitespace-pre-wrap break-words" dir="auto">
                      {item.body}
                    </p>
                    <p className="mt-1 flex flex-wrap gap-2 text-xs text-slate-700">
                      <span className="rounded bg-slate-100 px-1">
                        {item.scope === 'shared'
                          ? t('sharedBadge')
                          : item.agentIds.length > 0
                            ? item.agentIds.map(agentName).join(locale === 'ar' ? '، ' : ', ')
                            : ta('needsAgents')}
                      </span>
                      {item.sourceDocumentId ? (
                        <span data-testid="item-file">
                          {t.rich('fromFile', {
                            name: item.sourceRef ?? '',
                            bdi: (chunks) => <bdi>{chunks}</bdi>,
                          })}
                        </span>
                      ) : null}
                      {item.validUntil ? (
                        <span>
                          {t('validUntil', {
                            date: format.dateTime(new Date(`${item.validUntil}T00:00:00`), {
                              dateStyle: 'medium',
                            }),
                          })}
                        </span>
                      ) : null}
                      {item.stale ? (
                        <span className="rounded bg-amber-100 px-1 font-medium text-amber-950">
                          {t('stale')}
                        </span>
                      ) : null}
                      {item.sourceRef && !item.sourceDocumentId ? <bdi>{item.sourceRef}</bdi> : null}
                    </p>
                    <div className="mt-2 flex gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            id: item.id,
                            access: item.sourceDocumentId
                              ? null
                              : item.scope === 'shared'
                                ? { scope: 'shared' }
                                : { scope: 'agents', agentIds: item.agentIds },
                          })
                        }
                        className="rounded-md border border-slate-300 px-2 py-0.5"
                      >
                        {t('edit')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void remove(item.id)}
                        className="rounded-md border border-red-300 px-2 py-0.5 text-red-800"
                      >
                        {t('delete')}
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'items' ? (
        <section aria-labelledby={`${ids}-trash`} className="mt-6">
          <h3 id={`${ids}-trash`} className="text-lg font-semibold">
            {t('trashTitle')}
          </h3>
          {trash.length === 0 ? <p className="mt-1 text-sm text-slate-700">{t('trashEmpty')}</p> : null}
          <ul className="mt-2 space-y-2" data-testid="kb-trash">
            {trash.map((x) => (
              <li
                key={x.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-3 text-sm"
              >
                <span className="min-w-0 break-words" dir="auto">
                  {x.title}
                </span>
                <span className="text-xs text-slate-700">
                  {t.rich('purgeOn', {
                    date: format.dateTime(new Date(x.purgeAt), { dateStyle: 'medium' }),
                    bdi: (chunks) => <bdi>{chunks}</bdi>,
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => void restore(x.id)}
                  className="rounded-md border border-slate-300 px-3 py-1"
                >
                  {t('restore')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <dialog
        ref={dialog}
        aria-labelledby={`${ids}-conflict`}
        onCancel={() => setPending(null)}
        className="w-full max-w-md rounded-lg p-0 backdrop:bg-slate-900/40"
        data-testid="kb-conflict"
      >
        {pending ? (
          <div className="p-5 text-sm">
            <h2 id={`${ids}-conflict`} className="text-lg font-semibold">
              {t('conflictTitle')}
            </h2>
            <p className="mt-1">{t('conflictBody')}</p>
            <ul className="mt-2 space-y-2">
              {pending.candidates.map((c) => (
                <li key={c.kbItemId} className="rounded bg-slate-50 p-2">
                  <span className="me-2 rounded bg-amber-100 px-1 text-xs font-medium text-amber-950">
                    {t(`flag_${c.flag}`)}
                  </span>
                  <span dir="auto">{c.excerpt}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => resolve('discard')}
                className="rounded-md border border-slate-300 px-3 py-2"
              >
                {t('discard')}
              </button>
              <button
                type="button"
                onClick={() => resolve('replace')}
                className="rounded-md border border-slate-300 px-3 py-2"
              >
                {t('replace')}
              </button>
              <button
                type="button"
                onClick={() => resolve('keep_both')}
                className="rounded-md bg-brand-700 px-3 py-2 font-semibold text-white"
              >
                {t('keepBoth')}
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </section>
  );
}
