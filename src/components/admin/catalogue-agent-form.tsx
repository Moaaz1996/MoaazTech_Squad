'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { intlLocaleOf, type Locale } from '@/lib/i18n/config';

import { api, type Problem } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL, SELECT } from '../ui/field';
import { ReasonField, reasonOf } from './reason-dialog';
import { SkillsEditor, skillKey, type SkillDraft } from './skills-editor';
import { useSingleRun } from './use-single-run';

export interface CatalogueText {
  nameEn: string;
  nameAr: string;
  roleEn: string;
  roleAr: string;
  aliases: string[];
  disclaimer: 'legal' | 'finance' | 'hr' | null;
  instructions: string;
  skills: SkillDraft[];
}

const EMPTY: CatalogueText = {
  nameEn: '',
  nameAr: '',
  roleEn: '',
  roleAr: '',
  aliases: [],
  disclaimer: null,
  instructions: '',
  skills: [],
};
const MAX_INSTRUCTIONS = 8000;
const DISCLAIMERS = ['legal', 'finance', 'hr'] as const;
const problemText = ({ title, detail }: Problem) => (detail ? `${title} ${detail}` : title);
const aliasesOf = (text: string) =>
  text
    .split(/[\s,،]+/)
    .map((word) => word.replace(/^@/, ''))
    .filter(Boolean);

/** New skills get their fixed name here; the others keep theirs, also after a new title. */
function withKeys(skills: SkillDraft[]): SkillDraft[] {
  const taken = skills.map((s) => s.key).filter(Boolean);
  return skills.map((skill) => {
    if (skill.key) return skill;
    const key = skillKey(skill.nameEn, taken);
    taken.push(key);
    return { ...skill, key };
  });
}

/**
 * US-113, US-128 (API-188, API-190; RULE-114): the text of an agent. Saving keeps a draft; customers get it only when the
 * platform owner publishes it. A sub-admin sends the draft for approval.
 */
export function CatalogueAgentForm({
  agentId,
  text = EMPTY,
  isOwner,
}: {
  /** Missing: a new agent. */
  agentId?: string;
  text?: CatalogueText;
  isOwner: boolean;
}) {
  const t = useTranslations('admin.agents');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [length, setLength] = useState([...text.instructions].length);
  const [skills, setSkills] = useState(text.skills);
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();
  const number = new Intl.NumberFormat(intlLocaleOf(locale));

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const { submitter } = event.nativeEvent as SubmitEvent;
    const submit = submitter?.getAttribute('data-submit') === 'approval';
    const form = new FormData(element);
    const value = (name: string) => String(form.get(name) ?? '').trim();
    void run(async () => {
      setMessage(null);
      const res = await api<{ id: string }>(
        locale,
        agentId ? `/admin/catalogue/agents/${agentId}/versions` : '/admin/catalogue/agents',
        {
          method: 'POST',
          body: {
            nameEn: value('nameEn'),
            nameAr: value('nameAr'),
            roleEn: value('roleEn'),
            roleAr: value('roleAr'),
            aliases: aliasesOf(value('aliases')),
            disclaimer: value('disclaimer') || null,
            instructions: value('instructions'),
            skills: withKeys(skills),
            ...(agentId ? {} : { visibility: value('visibility') }),
            submit,
            reason: reasonOf(form),
          },
        },
      );
      if (!res.ok) return setMessage({ kind: 'error', text: problemText(res.problem) });
      if (!agentId) return router.push(`/${locale}/admin/agents/${res.data.id}`);
      const reason = element.elements.namedItem('reason');
      if (reason instanceof HTMLTextAreaElement) reason.value = '';
      setMessage({ kind: 'success', text: t(submit ? 'sent' : 'draftSaved') });
      router.push(`/${locale}/admin/agents/${agentId}`);
      router.refresh();
    });
  }

  const field = (name: 'nameEn' | 'nameAr' | 'roleEn' | 'roleAr', max: number) => (
    <label className={LABEL}>
      {t(name)}
      <input
        {...nonCredentialInputProps}
        name={name}
        required
        maxLength={max}
        dir="auto"
        defaultValue={text[name]}
        className={`mt-1 ${INPUT}`}
      />
    </label>
  );
  return (
    <section
      className={`${CARD} p-4 sm:p-5`}
      aria-labelledby={`${id}-title`}
      data-testid="catalogue-agent-form"
    >
      <SectionTitle id={`${id}-title`}>{t(agentId ? 'editTitle' : 'newTitle')}</SectionTitle>
      <p className={HINT}>{t(isOwner ? 'editHelpOwner' : 'editHelp')}</p>
      <form {...nonCredentialFormProps} onSubmit={onSubmit} className="mt-4 grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {field('nameEn', 60)}
          {field('nameAr', 60)}
          {field('roleEn', 300)}
          {field('roleAr', 300)}
        </div>
        <div>
          <label className={LABEL} htmlFor={`${id}-aliases`}>
            {t('aliases')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${id}-aliases`}
            name="aliases"
            required
            dir="auto"
            defaultValue={text.aliases.join(' ')}
            aria-describedby={`${id}-aliases-hint`}
            className={`mt-1 ${INPUT}`}
          />
          <p id={`${id}-aliases-hint`} className={HINT}>
            {t('aliasesHelp')}
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={LABEL}>
            {t('disclaimer')}
            <select
              {...nonCredentialInputProps}
              name="disclaimer"
              defaultValue={text.disclaimer ?? ''}
              className={`mt-1 ${SELECT}`}
            >
              <option value="">{t('disclaimer_none')}</option>
              {DISCLAIMERS.map((key) => (
                <option key={key} value={key}>
                  {t(`disclaimer_${key}`)}
                </option>
              ))}
            </select>
          </label>
          {agentId ? null : (
            <label className={LABEL}>
              {t('visibility')}
              <select
                {...nonCredentialInputProps}
                name="visibility"
                defaultValue="all"
                className={`mt-1 ${SELECT}`}
              >
                <option value="all">{t('visibility_all')}</option>
                <option value="restricted">{t('visibility_restricted')}</option>
              </select>
            </label>
          )}
        </div>
        <div>
          <label className={LABEL} htmlFor={`${id}-instructions`}>
            {t('instructions')}
          </label>
          <textarea
            {...nonCredentialInputProps}
            id={`${id}-instructions`}
            name="instructions"
            required
            rows={16}
            dir="auto"
            defaultValue={text.instructions}
            onChange={(e) => setLength([...e.target.value].length)}
            aria-describedby={`${id}-instructions-hint`}
            className={`mt-1 ${INPUT}`}
          />
          <p
            id={`${id}-instructions-hint`}
            className={length > MAX_INSTRUCTIONS ? 'mt-1 text-xs text-err' : HINT}
          >
            {t('instructionsHelp', { count: number.format(length), max: number.format(MAX_INSTRUCTIONS) })}
          </p>
        </div>
        <SkillsEditor skills={skills} onChange={setSkills} />
        <div>
          <ReasonField />
        </div>
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        <div className="flex flex-wrap gap-2">
          {isOwner ? null : (
            <Button type="submit" data-submit="approval" loading={busy}>
              {t('sendForApproval')}
            </Button>
          )}
          <Button type="submit" variant={isOwner ? 'primary' : 'secondary'} loading={busy}>
            {t('saveDraft')}
          </Button>
        </div>
      </form>
    </section>
  );
}
