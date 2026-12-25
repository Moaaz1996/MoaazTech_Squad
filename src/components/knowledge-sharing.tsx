'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import type { KbAgentChoice } from './kb-manager';
import { Button } from './ui/button';
import { CARD } from './ui/card';
import { chipClasses } from './ui/chip';
import { Dialog } from './ui/dialog';
import { CHECK, HINT } from './ui/field';

/** The API's `SharingScope` (API-163, API-164). */
export interface SharingView {
  scope: 'private' | 'members' | 'account';
  memberIds?: string[];
}

/** What the API says about an item or a file (`KnowledgeRights`). */
export interface RightsView {
  createdByMe?: boolean;
  createdBy?: string | null;
  canEdit?: boolean;
  canDelete?: boolean;
  sharing?: SharingView | null;
}

/** The other people of the organization; null in a personal account, where nothing can be shared. */
export type Team = { id: string; name: string }[] | null;

export const ONLY_ME: SharingView = { scope: 'private' };

export const sharingComplete = (value: SharingView) =>
  value.scope !== 'members' || (value.memberIds?.length ?? 0) > 0;

export function saveSharing(locale: Locale, kind: 'item' | 'file', id: string, value: SharingView) {
  return api(locale, kind === 'item' ? `/kb/items/${id}/sharing` : `/documents/${id}/sharing`, {
    method: 'PUT',
    body:
      value.scope === 'members' ? { scope: value.scope, memberIds: value.memberIds } : { scope: value.scope },
  });
}

/** US-155 (RULE-158): only me (always the first choice), the whole team, or chosen members. */
export function SharingPicker({
  team,
  value,
  onChange,
  testId,
}: {
  team: { id: string; name: string }[];
  value: SharingView;
  onChange: (value: SharingView) => void;
  testId?: string;
}) {
  const t = useTranslations('sharing');
  const ids = useId();
  const chosen = value.memberIds ?? [];
  return (
    <fieldset className="mt-3" data-testid={testId}>
      <legend className="text-sm font-medium">{t('legend')}</legend>
      <div className="mt-2 flex flex-wrap gap-4 text-sm">
        {(['private', 'account', 'members'] as const)
          .filter((scope) => scope !== 'members' || team.length > 0)
          .map((scope) => (
            <label key={scope} className="flex cursor-pointer items-center gap-2">
              <input
                {...nonCredentialInputProps}
                type="radio"
                name={`${ids}-sharing`}
                value={scope}
                checked={value.scope === scope}
                onChange={() => onChange(scope === 'members' ? { scope, memberIds: chosen } : { scope })}
                className={CHECK}
              />{' '}
              {t(scope)}
            </label>
          ))}
      </div>
      {value.scope === 'members' ? (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={t('members')}>
          {team.map((p) => (
            <label
              key={p.id}
              className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-sm transition-colors duration-200 hover:border-accent has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:text-accent-ink"
            >
              <input
                {...nonCredentialInputProps}
                type="checkbox"
                value={p.id}
                className={CHECK}
                checked={chosen.includes(p.id)}
                onChange={(e) =>
                  onChange({
                    scope: 'members',
                    memberIds: e.target.checked ? [...chosen, p.id] : chosen.filter((x) => x !== p.id),
                  })
                }
              />{' '}
              <bdi className="break-all">{p.name}</bdi>
            </label>
          ))}
        </div>
      ) : null}
      {!sharingComplete(value) ? (
        <p className="mt-2 text-xs font-medium text-warn">{t('chooseMember')}</p>
      ) : null}
    </fieldset>
  );
}

/** Who gets it, and from whom it is; nothing in a personal account. */
export function SharingChip({ rights }: { rights: RightsView }) {
  const t = useTranslations('sharing');
  const { sharing, createdByMe, createdBy } = rights;
  if (!sharing) return null;
  const text = !createdByMe
    ? createdBy
      ? t.rich('from', { name: createdBy, bdi: (chunks) => <bdi>{chunks}</bdi> })
      : t('fromFormer')
    : sharing.scope === 'members'
      ? t('chipMembers', { count: sharing.memberIds?.length ?? 0 })
      : t(sharing.scope === 'private' ? 'chipPrivate' : 'chipAccount');
  return (
    <span
      className={chipClasses(sharing.scope === 'private' ? 'neutral' : 'accent')}
      data-testid="sharing-chip"
    >
      {text}
    </span>
  );
}

/** Changes who gets an item or a file; for what somebody else shares it can only be stopped. */
export function SharingDialog({
  target,
  team,
  onClose,
  onSaved,
}: {
  target: { kind: 'item' | 'file'; id: string; name: string; rights: RightsView };
  team: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations('sharing');
  const locale = useLocale() as Locale;
  const [value, setValue] = useState<SharingView>(target.rights.sharing ?? ONLY_ME);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = target.rights.canEdit === true;

  async function save() {
    if (busy || !sharingComplete(value)) return;
    setBusy(true);
    setError(null);
    const res = await saveSharing(locale, target.kind, target.id, editable ? value : ONLY_ME);
    setBusy(false);
    if (res.ok) onSaved();
    else setError(res.problem.title);
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={editable ? t('title') : t('stop')}
      description={editable ? <bdi className="break-all">{target.name}</bdi> : t('stopHelp')}
      testId="sharing-dialog"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button
            variant={editable ? 'primary' : 'danger'}
            onClick={() => void save()}
            loading={busy}
            disabled={editable && !sharingComplete(value)}
            data-testid="save-sharing"
          >
            {editable ? t('save') : t('stop')}
          </Button>
        </>
      }
    >
      {editable ? (
        <>
          <SharingPicker team={team} value={value} onChange={setValue} testId="sharing-picker" />
          <p className={HINT}>{t(target.kind === 'file' ? 'helpFile' : 'help')}</p>
        </>
      ) : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
    </Dialog>
  );
}

export interface LostKnowledgeView {
  agentIds: string[];
  items: number;
  files: number;
}

/** EC-312: an agent is not available any more; its knowledge is kept until the person decides. */
export function LostKnowledge({ lost, agents }: { lost: LostKnowledgeView | null; agents: KbAgentChoice[] }) {
  const t = useTranslations('sharing');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!lost) return null;
  const names = agents
    .filter((a) => lost.agentIds.includes(a.id))
    .map((a) => (locale === 'ar' ? a.nameAr : a.nameEn));

  async function answer(action: 'keep' | 'delete') {
    if (busy || !lost) return;
    setBusy(true);
    setError(null);
    const res = await api(locale, '/kb/unavailable-agents', {
      method: 'POST',
      body: { action, agentIds: lost.agentIds },
    });
    setBusy(false);
    if (!res.ok) return setError(res.problem.title);
    router.refresh();
  }

  return (
    <section
      aria-label={t('lostTitle')}
      className={`${CARD} mb-6 border-warn/40 p-4 text-sm sm:p-5`}
      data-testid="lost-knowledge"
    >
      <p className="font-medium">
        {t('lost', { count: names.length, agents: names.join(locale === 'ar' ? '، ' : ', ') })}
      </p>
      <p className={HINT}>{t('lostHelp', { files: lost.files, items: lost.items })}</p>
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="xs" disabled={busy} onClick={() => void answer('keep')}>
          {t('keep')}
        </Button>
        <Button size="xs" variant="danger" disabled={busy} onClick={() => void answer('delete')}>
          {t('deleteLost')}
        </Button>
      </div>
    </section>
  );
}
