'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { AccessPicker, accessBody, accessComplete } from './access-picker';
import { api } from './api-client';
import type { KnowledgeAccessView } from './file-upload';
import { FormMessage } from './form-message';
import {
  ONLY_ME,
  SharingChip,
  SharingDialog,
  SharingPicker,
  saveSharing,
  sharingComplete,
  type RightsView,
  type SharingView,
  type Team,
} from './knowledge-sharing';
import { Button } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { Dialog, useConfirm } from './ui/dialog';
import { EmptyState } from './ui/empty-state';
import { CHECK } from './ui/field';
import { SkeletonList } from './ui/skeleton';
import { useFormMessage, useUndo } from './ui/toast';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { INPUT, INPUT_INLINE } from './ui/field';
import { buttonClasses } from './ui/button';
import { chipClasses } from './ui/chip';

export interface KbAgentChoice {
  id: string;
  nameEn: string;
  nameAr: string;
  /** RULE-158: false for an agent that this person cannot use any more. */
  available?: boolean;
}

interface KbItemView extends RightsView {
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

export function KbManager({
  agents,
  team = null,
  tab,
}: {
  agents: KbAgentChoice[];
  team?: Team;
  tab: 'items' | 'suggestions';
}) {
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
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const undo = useUndo();
  const [confirmAction, confirmElement] = useConfirm();
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [access, setAccess] = useState<KnowledgeAccessView>({ scope: 'shared' });
  const [editing, setEditing] = useState<{ id: string; access: KnowledgeAccessView | null } | null>(null);
  const [sharing, setSharing] = useState<SharingView>(ONLY_ME);
  const [sharingOf, setSharingOf] = useState<KbItemView | null>(null);
  const ta = useTranslations('access');
  const ts = useTranslations('sharing');
  const form = useRef<HTMLFormElement>(null);

  const agentName = (id: string | null) => {
    const a = agents.find((x) => x.id === id);
    return a ? (locale === 'ar' ? a.nameAr : a.nameEn) : '';
  };

  /** EC-312: only for agents that this person cannot use any more. */
  const isGone = (item: KbItemView) =>
    item.scope === 'agents' &&
    item.agentIds.length > 0 &&
    !item.agentIds.some((id) => agents.some((a) => a.id === id && a.available !== false));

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
      setLoaded(true);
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

  async function create(body: Record<string, unknown>) {
    const res = await api<KbItemView>(locale, '/kb/items', {
      method: 'POST',
      body,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });
    if (res.ok) {
      setPending(null);
      const shared =
        res.status !== 204 && team && sharing.scope !== 'private'
          ? await saveSharing(locale, 'item', res.data.id, sharing)
          : null;
      setMessage(
        shared && !shared.ok
          ? {
              kind: 'error',
              text: ts('notShared', { name: res.data.title ?? t('itemName'), reason: shared.problem.title }),
            }
          : { kind: 'success', text: res.status === 204 ? t('discarded') : t('added') },
      );
      setSharing(ONLY_ME);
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
    const ok = await confirmAction({
      title: t('delete'),
      description: t('deleteConfirm'),
      confirmLabel: t('delete'),
    });
    if (!ok) return;
    const res = await api(locale, `/kb/items/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setMessage(null);
      // CR-012 (RULE-079): Undo restores the item (API-107); agents use it again from their next answer.
      undo({ text: t('deleted'), onUndo: () => restore(id) });
    } else setMessage({ kind: 'error', text: res.problem.title });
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
      <p className="text-sm text-mute">
        {tab === 'items' ? t('intro') : t('proposalsIntro')} {team ? ts('intro') : null}
      </p>

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      {tab === 'items' ? (
        <form
          {...nonCredentialFormProps}
          ref={form}
          className={`${CARD} mt-4 p-4 sm:p-5`}
          aria-labelledby={`${ids}-add`}
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            if (!accessComplete(access)) {
              setMessage({ kind: 'error', text: ta('chooseAgent') });
              return;
            }
            if (!sharingComplete(sharing)) {
              setMessage({ kind: 'error', text: ts('chooseMember') });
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
          <h3 id={`${ids}-add`} className="text-[17px] font-semibold">
            {t('addTitle')}
          </h3>
          <label htmlFor={`${ids}-title`} className="mt-3 block text-sm font-medium">
            {t('titleLabel')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${ids}-title`}
            name="title"
            maxLength={200}
            dir="auto"
            className={`mt-1 ${INPUT}`}
          />
          <label htmlFor={`${ids}-body`} className="mt-3 block text-sm font-medium">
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
            className={`mt-1 ${INPUT}`}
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
                className={`mt-1 ${INPUT_INLINE}`}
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
                className={`mt-1 ${INPUT}`}
              />
            </div>
          </div>
          <AccessPicker agents={agents} value={access} onChange={setAccess} testId="item-access" />
          {team ? (
            <SharingPicker team={team} value={sharing} onChange={setSharing} testId="item-sharing" />
          ) : null}
          <button type="submit" className={`mt-3 ${buttonClasses('primary')}`}>
            {t('add')}
          </button>
        </form>
      ) : null}

      {tab === 'suggestions' ? (
        <section id="proposals" aria-labelledby={`${ids}-proposals`} className="mt-4">
          <SectionTitle id={`${ids}-proposals`}>{t('proposalsTitle')}</SectionTitle>
          {proposals.length === 0 ? <p className="mt-1 text-sm text-mute">{t('proposalsEmpty')}</p> : null}
          <ul className="mt-2 space-y-2" data-testid="proposals">
            {proposals.map((p) => (
              <li
                key={p.id}
                className="animate-card-in rounded-card border border-line bg-surface p-4 text-sm shadow-card"
              >
                <p className="text-xs text-mute">
                  {t(`proposalKind_${p.kind}`)} · {t(`origin_${p.origin}`)}
                  {p.targetAgentId ? ` · ${agentName(p.targetAgentId)}` : ''}
                  {p.flag !== 'none' ? (
                    <span className={`ms-2 ${chipClasses('warn')}`}>{t(`flag_${p.flag}`)}</span>
                  ) : null}
                </p>
                {isChatQuestion(p) ? (
                  <>
                    {!p.relatedKbItemId || p.relatedKbItemId in existing ? (
                      <p
                        className="mt-1 whitespace-pre-wrap break-words text-ink"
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
                            ? 'rounded-control bg-brand-gradient-strong px-3 py-1 font-semibold text-on-brand'
                            : 'rounded-control border border-line px-3 py-1'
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
                      className={buttonClasses('primary', 'xs')}
                    >
                      {t('accept')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void decide(p.id, { decision: 'reject' })}
                      className={buttonClasses('secondary', 'xs')}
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
          <SectionTitle id={`${ids}-items`}>{t('itemsTitle')}</SectionTitle>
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
                className={`mt-1 ${INPUT}`}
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
                className={`mt-1 ${INPUT_INLINE}`}
              >
                <option value="">{t('scopeAll')}</option>
                <option value="shared">{t('scopeShared')}</option>
                <option value="agents">{t('scopeAgents')}</option>
              </select>
            </div>
            <label className="flex items-center gap-2 pb-2.5 text-sm">
              <input {...nonCredentialInputProps} type="checkbox" name="stale" className={CHECK} />{' '}
              {t('staleOnly')}
            </label>
            <button type="submit" className={buttonClasses('secondary')}>
              {t('searchButton')}
            </button>
          </form>
          {!loaded ? (
            <div className="mt-3">
              <SkeletonList rows={3} />
            </div>
          ) : items.length === 0 ? (
            <EmptyState icon="knowledge">{t('empty')}</EmptyState>
          ) : null}
          <ul className="mt-2 space-y-2" data-testid="kb-items">
            {items.map((item) => (
              <li
                key={item.id}
                className="rounded-card border border-line bg-surface shadow-card p-3 text-sm"
              >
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
                      className={`mt-1 ${INPUT}`}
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
                      className={`mt-1 ${INPUT_INLINE}`}
                    />
                    {editing.access ? (
                      <AccessPicker
                        agents={agents}
                        value={editing.access}
                        onChange={(value) => setEditing({ id: item.id, access: value })}
                        testId="edit-item-access"
                      />
                    ) : (
                      <p className="mt-2 text-xs text-mute">{t('accessFollowsFile')}</p>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button type="submit" className={buttonClasses('primary', 'xs')}>
                        {t('save')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className={buttonClasses('secondary', 'xs')}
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
                    <p className="mt-1 flex flex-wrap gap-2 text-xs text-mute">
                      <span className={chipClasses('neutral')}>
                        {item.scope === 'shared'
                          ? t('sharedBadge')
                          : item.agentIds.length > 0
                            ? item.agentIds.map(agentName).join(locale === 'ar' ? '، ' : ', ')
                            : ta('needsAgents')}
                      </span>
                      <SharingChip rights={item} />
                      {isGone(item) ? <span className={chipClasses('warn')}>{ts('gone')}</span> : null}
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
                      {item.stale ? <span className={chipClasses('warn')}>{t('stale')}</span> : null}
                      {item.sourceRef && !item.sourceDocumentId ? <bdi>{item.sourceRef}</bdi> : null}
                    </p>
                    {item.canEdit || item.canDelete ? (
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        {item.canEdit ? (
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
                            className={buttonClasses('secondary', 'xs')}
                          >
                            {t('edit')}
                          </button>
                        ) : null}
                        {team && !item.sourceDocumentId ? (
                          <button
                            type="button"
                            onClick={() => setSharingOf(item)}
                            className={buttonClasses('secondary', 'xs')}
                            data-testid="share"
                          >
                            {item.canEdit
                              ? ts(item.sharing?.scope === 'private' ? 'share' : 'change')
                              : ts('stop')}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void remove(item.id)}
                          className={buttonClasses('danger', 'xs')}
                        >
                          {t('delete')}
                        </button>
                      </div>
                    ) : null}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {tab === 'items' ? (
        <section aria-labelledby={`${ids}-trash`} className="mt-6">
          <SectionTitle id={`${ids}-trash`}>{t('trashTitle')}</SectionTitle>
          {loaded && trash.length === 0 ? <p className="mt-2 text-sm text-mute">{t('trashEmpty')}</p> : null}
          <ul className="mt-2 space-y-2" data-testid="kb-trash">
            {trash.map((x) => (
              <li
                key={x.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-dashed border-line bg-surface p-3 text-sm"
              >
                <span className="min-w-0 break-words" dir="auto">
                  {x.title}
                </span>
                <span className="text-xs text-mute">
                  {t.rich('purgeOn', {
                    date: format.dateTime(new Date(x.purgeAt), { dateStyle: 'medium' }),
                    bdi: (chunks) => <bdi>{chunks}</bdi>,
                  })}
                </span>
                <button
                  type="button"
                  onClick={() => void restore(x.id)}
                  className={buttonClasses('secondary', 'xs')}
                >
                  {t('restore')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <Dialog
        open={pending !== null}
        onClose={() => setPending(null)}
        title={t('conflictTitle')}
        description={t('conflictBody')}
        testId="kb-conflict"
        footer={
          <>
            <Button variant="secondary" onClick={() => resolve('discard')}>
              {t('discard')}
            </Button>
            <Button variant="secondary" onClick={() => resolve('replace')}>
              {t('replace')}
            </Button>
            <Button onClick={() => resolve('keep_both')}>{t('keepBoth')}</Button>
          </>
        }
      >
        {pending ? (
          <ul className="space-y-2 text-sm">
            {pending.candidates.map((c) => (
              <li key={c.kbItemId} className="rounded-control border border-line bg-surface-2 p-3">
                <span className={`${chipClasses('warn')} me-2`}>{t(`flag_${c.flag}`)}</span>
                <span dir="auto">{c.excerpt}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </Dialog>
      {confirmElement}
      {sharingOf && team ? (
        <SharingDialog
          target={{
            kind: 'item',
            id: sharingOf.id,
            name: sharingOf.title ?? sharingOf.body.slice(0, 80),
            rights: sharingOf,
          }}
          team={team}
          onClose={() => setSharingOf(null)}
          onSaved={() => {
            setSharingOf(null);
            setMessage({ kind: 'success', text: ts('saved') });
            void load();
          }}
        />
      ) : null}
    </section>
  );
}
