'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { pageOf } from '@/lib/page-numbers';
import type { Rows } from '@/lib/rows';

import { AccessPicker, accessBody, accessComplete } from './access-picker';
import { AccessLabels } from './agent-labels';
import { api } from './api-client';
import type { KnowledgeAccessView } from './file-upload';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import type { KbAgentChoice } from './kb-agent';
import { ConflictDialog, type Candidate } from './kb-conflict';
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
import { MessageText } from './message-text';
import { Button, buttonClasses } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { chipClasses } from './ui/chip';
import { useConfirm } from './ui/dialog';
import { EmptyState } from './ui/empty-state';
import { CHECK, INPUT, INPUT_INLINE, SELECT } from './ui/field';
import { Icon } from './ui/icons';
import { Pagination, type PagingView } from './ui/pagination';
import { RowActions, type RowAction } from './ui/row-actions';
import { SkeletonList } from './ui/skeleton';
import { useFormMessage, useUndo } from './ui/toast';
import { useAddress } from './ui/use-address';
import { useRows } from './ui/use-rows';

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
  createdAt: string;
  stale: boolean;
}

/** RULE-197: an item without a title shows its first line; the rest is its text. */
function partsOf(item: KbItemView): { title: string; text: string } {
  if (item.title) return { title: item.title, text: item.body };
  const [first = '', ...rest] = item.body.trim().split('\n');
  return { title: first.replace(/^#+ /u, ''), text: rest.join('\n').trim() };
}

/** The first lines without the signs of headings, lists and bold words. */
const previewOf = (text: string) =>
  text
    .slice(0, 400)
    .replace(/^(?:#+|[-*•]) +/gmu, '')
    .replaceAll('**', '')
    .replace(/\s+/gu, ' ');

/**
 * Knowledge → Knowledge items (US-022, US-025, US-058, US-059, US-187; FR-020, FR-023, FR-024, FR-095, FR-096, FR-213): short cards
 * that open when pressed (RULE-197), search and filters by agent and file in the address, numbered pages (RULE-198). Duplicates and
 * conflicts: nothing is stored until the person chooses (RULE-020). An item taken from a knowledge file follows the file's agents
 * (RULE-076); other items keep their own access, edited with the same picker (RULE-017).
 */
export function KnowledgeItems({
  agents,
  files,
  team = null,
  rows: initialRows,
}: {
  agents: KbAgentChoice[];
  files: { id: string; name: string }[];
  team?: Team;
  rows: Rows;
}) {
  const t = useTranslations('kb');
  const tu = useTranslations('ui');
  const ta = useTranslations('access');
  const ts = useTranslations('sharing');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const ids = useId();
  const [address, go] = useAddress();
  const q = (address.get('q') ?? '').slice(0, 200);
  const agent = address.get('agent') ?? '';
  const agentKnown = agent === 'shared' || agents.some((a) => a.id === agent) ? agent : '';
  const file = files.find((f) => f.id === address.get('file'))?.id ?? '';
  const stale = address.get('stale') === '1';
  const page = pageOf(address.get('page'));
  const filtered = Boolean(q || agentKnown || file || stale);
  const [rows, setRows] = useRows('kb-items', initialRows);
  const [items, setItems] = useState<KbItemView[]>([]);
  const [paging, setPaging] = useState<PagingView | null>(null);
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const undo = useUndo();
  const [confirmAction, confirmElement] = useConfirm();
  const [loaded, setLoaded] = useState(false);
  const [pending, setPending] = useState<{ body: Record<string, unknown>; candidates: Candidate[] } | null>(
    null,
  );
  const [access, setAccess] = useState<KnowledgeAccessView>({ scope: 'shared' });
  const [editing, setEditing] = useState<{ item: KbItemView; access: KnowledgeAccessView | null } | null>(
    null,
  );
  const [sharing, setSharing] = useState<SharingView>(ONLY_ME);
  const [sharingOf, setSharingOf] = useState<KbItemView | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const newest = useRef(0);

  /** EC-312: only for agents that this person cannot use any more. */
  const isGone = (item: KbItemView) =>
    item.scope === 'agents' &&
    item.agentIds.length > 0 &&
    !item.agentIds.some((id) => agents.some((a) => a.id === id && a.available !== false));

  const load = useCallback(() => {
    const mine = ++newest.current;
    const params = new URLSearchParams({ page: String(page), limit: String(rows) });
    if (q) params.set('q', q);
    if (agentKnown === 'shared') params.set('scope', 'shared');
    else if (agentKnown) params.set('agentId', agentKnown);
    if (file) params.set('documentId', file);
    if (stale) params.set('stale', 'true');
    return api<{ items: KbItemView[]; paging: PagingView }>(locale, `/kb/items?${params.toString()}`).then(
      (list) => {
        if (mine !== newest.current) return; // other filters or another page were chosen meanwhile
        setLoaded(true);
        if (!list.ok) return setMessage({ kind: 'error', text: list.problem.title });
        setItems(list.data.items);
        setPaging(list.data.paging);
        const shown = list.data.paging.page;
        if (shown !== page) go({ page: shown > 1 ? String(shown) : null }); // EC-377
      },
    );
  }, [agentKnown, file, go, locale, page, q, rows, setMessage, stale]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Filters and page in the address; other filters start at the first page. */
  const open = (changes: Record<string, string | null>) => go({ page: null, rows: null, ...changes });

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
      if (res.status !== 204) {
        form.current?.reset();
        setAdding(false);
        open({ page: null });
      }
      setAccess({ scope: 'shared' });
      await load();
      return;
    }
    const problem = res.problem;
    if (problem.code === 'KB_DUPLICATE_OR_CONFLICT' && problem.candidates) {
      setPending({ body, candidates: problem.candidates });
      return;
    }
    setMessage({ kind: 'error', text: problem.title });
  }

  /** EC-396: what was deleted in another window is said, and the list shows how it is now. */
  async function failed(problem: { title: string; code: string }, text: string) {
    await load();
    setMessage({ kind: 'error', text: problem.code === 'NOT_FOUND' ? text : problem.title });
  }

  async function remove(id: string) {
    const ok = await confirmAction({
      title: t('delete'),
      description: t('deleteConfirm'),
      confirmLabel: t('delete'),
    });
    if (!ok) return;
    const res = await api(locale, `/kb/items/${id}`, { method: 'DELETE' });
    if (!res.ok) return failed(res.problem, t('changedElsewhere'));
    setMessage(null);
    // CR-012 (RULE-079): Undo restores the item (API-107); agents use it again from their next answer.
    undo({ text: t('deleted'), onUndo: () => restore(id) });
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
    const itemAccess = editing?.item.id === id ? editing.access : null;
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
    if (!res.ok) return failed(res.problem, t('editedGone'));
    setEditing(null);
    setMessage(null);
    await load();
  }

  const toggle = (id: string) =>
    setOpened((set) => {
      const next = new Set(set);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  function actionsOf(item: KbItemView): RowAction[] {
    const named = (label: string) => ({ label, name: `${label}: ${partsOf(item).title.slice(0, 80)}` });
    const share = item.canEdit ? ts(item.sharing?.scope === 'private' ? 'share' : 'change') : ts('stop');
    return [
      ...(item.canEdit
        ? [
            {
              icon: 'edit' as const,
              ...named(t('edit')),
              onSelect: () =>
                setEditing({
                  item,
                  access: item.sourceDocumentId
                    ? null
                    : item.scope === 'shared'
                      ? { scope: 'shared' }
                      : { scope: 'agents', agentIds: item.agentIds },
                }),
            },
          ]
        : []),
      ...(team && !item.sourceDocumentId
        ? [{ icon: 'people' as const, ...named(share), testId: 'share', onSelect: () => setSharingOf(item) }]
        : []),
      { icon: 'trash' as const, ...named(t('delete')), danger: true, onSelect: () => void remove(item.id) },
    ];
  }

  // EC-396: the card that is being changed stays, with its text, also when the list does not have it any more.
  const shown = editing && !items.some((i) => i.id === editing.item.id) ? [editing.item, ...items] : items;

  const card = (item: KbItemView) => {
    const { title, text } = partsOf(item);
    const isOpen = opened.has(item.id);
    return (
      <>
        <div className="flex items-start gap-2">
          <div className="relative min-w-0 flex-1 rounded-control transition-colors hover:bg-surface-2">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => toggle(item.id)}
              className="flex w-full items-start gap-2 p-1 text-start font-semibold after:absolute after:inset-0 after:rounded-control"
              data-testid="item-open"
            >
              <Icon
                name="chevron"
                size={16}
                className={`mt-0.5 shrink-0 text-mute transition-transform ${isOpen ? 'rotate-90' : 'rtl:-scale-x-100'}`}
              />
              <span dir="auto" className={`min-w-0 flex-1 break-words ${isOpen ? '' : 'line-clamp-1'}`}>
                {title}
              </span>
            </button>
            {text && !isOpen ? (
              <p dir="auto" className="line-clamp-2 ps-7 pe-1 pb-1 break-words text-mute">
                {previewOf(text)}
              </p>
            ) : null}
          </div>
          {item.canEdit || item.canDelete ? (
            <RowActions label={t('actionsItem', { title: title.slice(0, 80) })} actions={actionsOf(item)} />
          ) : null}
        </div>
        {text && isOpen ? (
          <div className="mt-1 ps-7 pe-2 break-words" data-testid="item-text">
            <MessageText text={text} uiLanguage={locale} />
          </div>
        ) : null}
        <div className="mt-2 ps-7">
          <AccessLabels access={item} agents={agents} testId="item-agents" />
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-mute">
            <bdi>{format.dateTime(new Date(item.createdAt), { dateStyle: 'medium' })}</bdi>
            {item.sourceDocumentId ? (
              <span data-testid="item-file">
                ·{' '}
                {t.rich('fromFile', {
                  name: item.sourceRef ?? '',
                  bdi: (chunks) => <bdi>{chunks}</bdi>,
                })}
              </span>
            ) : item.sourceRef ? (
              <span>
                · <bdi>{item.sourceRef}</bdi>
              </span>
            ) : null}
            {item.validUntil ? (
              <span>
                ·{' '}
                {t('validUntil', {
                  date: format.dateTime(new Date(`${item.validUntil}T00:00:00`), { dateStyle: 'medium' }),
                })}
              </span>
            ) : null}
            <SharingChip rights={item} />
            {isGone(item) ? <span className={chipClasses('warn')}>{ts('gone')}</span> : null}
            {item.stale ? <span className={chipClasses('warn')}>{t('stale')}</span> : null}
          </p>
        </div>
      </>
    );
  };

  return (
    <section aria-labelledby={`${ids}-items`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <SectionTitle id={`${ids}-items`}>{t('itemsTitle')}</SectionTitle>
          <p className="mt-1 max-w-prose text-sm text-mute">
            {t('intro')} {team ? ts('intro') : null}
          </p>
        </div>
        <Button
          variant={adding ? 'secondary' : 'primary'}
          aria-expanded={adding}
          aria-controls={`${ids}-form`}
          onClick={() => setAdding((on) => !on)}
          data-testid="kb-add-open"
        >
          <Icon name={adding ? 'close' : 'plus'} size={18} />
          {adding ? t('addClose') : t('addOpen')}
        </Button>
      </div>

      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}

      <form
        id={`${ids}-form`}
        hidden={!adding}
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

      <form
        {...nonCredentialFormProps}
        key={`${q}|${agentKnown}|${file}|${stale}`}
        role="search"
        className="mt-4 flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          open({ q: String(new FormData(e.currentTarget).get('q') ?? '').trim() });
        }}
      >
        <div className="min-w-0 flex-1 basis-56">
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
            defaultValue={q}
            className={`mt-1 ${INPUT}`}
          />
        </div>
        <div className="min-w-0 flex-1 basis-40">
          <label htmlFor={`${ids}-agent`} className="block text-sm font-medium">
            {t('scopeLabel')}
          </label>
          <select
            {...nonCredentialInputProps}
            id={`${ids}-agent`}
            value={agentKnown}
            onChange={(e) => open({ agent: e.target.value })}
            className={`mt-1 ${SELECT}`}
            data-testid="filter-agent"
          >
            <option value="">{t('scopeAll')}</option>
            <option value="shared">{t('scopeShared')}</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {locale === 'ar' ? a.nameAr : a.nameEn}
              </option>
            ))}
          </select>
        </div>
        {files.length > 0 ? (
          <div className="min-w-0 flex-1 basis-40">
            <label htmlFor={`${ids}-file`} className="block text-sm font-medium">
              {t('fileLabel')}
            </label>
            <select
              {...nonCredentialInputProps}
              id={`${ids}-file`}
              value={file}
              onChange={(e) => open({ file: e.target.value })}
              className={`mt-1 ${SELECT}`}
              data-testid="filter-file"
            >
              <option value="">{t('fileAll')}</option>
              {files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <label className="flex items-center gap-2 pb-2.5 text-sm">
          <input
            {...nonCredentialInputProps}
            type="checkbox"
            checked={stale}
            onChange={(e) => open({ stale: e.target.checked ? '1' : null })}
            className={CHECK}
          />{' '}
          {t('staleOnly')}
        </label>
        <button type="submit" className={buttonClasses('secondary')}>
          {t('searchButton')}
        </button>
        {filtered ? (
          <Button variant="ghost" onClick={() => open({ q: null, agent: null, file: null, stale: null })}>
            {tu('clearFilters')}
          </Button>
        ) : null}
      </form>

      {!loaded ? (
        <div className="mt-3">
          <SkeletonList rows={3} />
        </div>
      ) : shown.length === 0 ? (
        <EmptyState icon="knowledge">{t('empty')}</EmptyState>
      ) : null}
      <ul className="mt-4 space-y-2" data-testid="kb-items">
        {shown.map((item) => (
          <li
            key={item.id}
            className="rounded-card border border-line bg-surface p-2 text-sm shadow-card transition-colors duration-200 hover:border-accent/50 sm:p-3"
          >
            {editing?.item.id === item.id ? (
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
                  rows={6}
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
                    onChange={(value) => setEditing({ item, access: value })}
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
              card(item)
            )}
          </li>
        ))}
      </ul>
      {paging && paging.total > 0 ? (
        <p className="mt-4 text-center text-sm text-mute" data-testid="list-total">
          {t('total', { count: paging.total })}
        </p>
      ) : null}
      <Pagination
        paging={paging}
        label={t('itemsPages')}
        onPage={(to) => {
          go({ page: to > 1 ? String(to) : null, rows: null });
          document.getElementById(`${ids}-items`)?.scrollIntoView({ block: 'nearest' });
        }}
        rows={rows}
        onRows={(next, to) => {
          setRows(next);
          go({ page: to > 1 ? String(to) : null, rows: null });
        }}
      />

      <ConflictDialog
        candidates={pending?.candidates ?? null}
        onClose={() => setPending(null)}
        onResolve={(resolution) => {
          if (pending) void create({ ...pending.body, resolution });
        }}
      />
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
