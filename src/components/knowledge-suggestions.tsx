'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';
import { pageOf } from '@/lib/page-numbers';
import type { Rows } from '@/lib/rows';

import { api } from './api-client';
import { FormMessage } from './form-message';
import type { KbAgentChoice } from './kb-agent';
import { ConflictDialog, type Candidate } from './kb-conflict';
import { buttonClasses } from './ui/button';
import { SectionTitle } from './ui/card';
import { chipClasses } from './ui/chip';
import { Pagination, type PagingView } from './ui/pagination';
import { useFormMessage } from './ui/toast';
import { useAddress } from './ui/use-address';
import { useRows } from './ui/use-rows';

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

const QUESTION_CHOICE_KEY = {
  keep_old: 'keepOld',
  use_new: 'useNew',
  keep_both: 'questionKeepBoth',
} as const;

/**
 * Knowledge → Suggestions (US-022, US-025, US-048; RULE-016, RULE-048): what waits for the person: accept or reject, or answer a
 * question from a chat (RULE-078). CR-045 (RULE-198): numbered pages.
 */
export function KnowledgeSuggestions({ agents, rows: initialRows }: { agents: KbAgentChoice[]; rows: Rows }) {
  const t = useTranslations('kb');
  const locale = useLocale() as Locale;
  const ids = useId();
  const [address, go] = useAddress();
  const page = pageOf(address.get('page'));
  const [rows, setRows] = useRows('suggestions', initialRows);
  const [proposals, setProposals] = useState<ProposalView[]>([]);
  const [paging, setPaging] = useState<PagingView | null>(null);
  /** Text of the compared item per id (null: no longer in the knowledge base, e.g. moved to the Trash). */
  const [existing, setExisting] = useState<Record<string, string | null>>({});
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [pending, setPending] = useState<{ id: string; candidates: Candidate[] } | null>(null);

  const agentName = (id: string | null) => {
    const a = agents.find((x) => x.id === id);
    return a ? (locale === 'ar' ? a.nameAr : a.nameEn) : '';
  };
  const open = useCallback((to: number) => go({ page: to > 1 ? String(to) : null, rows: null }), [go]);

  const load = useCallback(
    () =>
      api<{ items: ProposalView[]; paging: PagingView }>(
        locale,
        `/kb/proposals?status=pending&page=${page}&limit=${rows}`,
      ).then(async (inbox) => {
        if (!inbox.ok) return;
        setProposals(inbox.data.items);
        setPaging(inbox.data.paging);
        if (inbox.data.paging.page !== page) open(inbox.data.paging.page); // EC-377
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
            const res = await api<{ body: string }>(locale, `/kb/items/${id}`);
            return [id, res.ok ? res.data.body : null] as const;
          }),
        );
        setExisting(Object.fromEntries(texts));
      }),
    [locale, open, page, rows],
  );

  useEffect(() => {
    void load();
  }, [load]);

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
      setPending({ id, candidates: problem.candidates });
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

  return (
    <section aria-labelledby={`${ids}-proposals`}>
      <p className="text-sm text-mute">{t('proposalsIntro')}</p>
      {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
      <div id="proposals" className="mt-4">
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
        <Pagination
          paging={paging}
          label={t('proposalsPages')}
          onPage={open}
          rows={rows}
          onRows={(next, to) => {
            setRows(next);
            open(to);
          }}
        />
      </div>
      <ConflictDialog
        candidates={pending?.candidates ?? null}
        onClose={() => setPending(null)}
        onResolve={(conflictResolution) => {
          if (pending) void decide(pending.id, { decision: 'accept', conflictResolution });
        }}
      />
    </section>
  );
}
