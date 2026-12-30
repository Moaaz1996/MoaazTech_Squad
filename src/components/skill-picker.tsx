'use client';

import { useLocale, useTranslations } from 'next-intl';

import type { Locale } from '@/lib/i18n/config';

import type { ChatAgent, SkillView } from './chat-types';
import { AgentAvatar } from './ui/agent-avatar';
import { Dialog } from './ui/dialog';
import { Icon } from './ui/icons';

/** The words of a skill in the language of the screen. */
export const skillText = (skill: SkillView, locale: Locale) =>
  locale === 'ar'
    ? { name: skill.nameAr, description: skill.descriptionAr, hint: skill.hintAr }
    : { name: skill.nameEn, description: skill.descriptionEn, hint: skill.hintEn };

/** US-161 (RULE-164): the skills of the agents this person may use, by agent. One press chooses the skill. */
export function SkillPicker({
  open,
  skills,
  agents,
  onChoose,
  onClose,
}: {
  open: boolean;
  skills: SkillView[];
  agents: ChatAgent[];
  onChoose: (skill: SkillView) => void;
  onClose: () => void;
}) {
  const t = useTranslations('chat');
  const locale = useLocale() as Locale;
  const groups = agents
    .map((agent) => ({ agent, own: skills.filter((s) => s.agentId === agent.id) }))
    .filter((g) => g.own.length > 0);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={
        <span className="flex items-center justify-between gap-3">
          {t('skillsTitle')}
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-chip text-mute hover:bg-surface-2 hover:text-ink"
          >
            <Icon name="close" size={18} />
            <span className="sr-only">{t('skillsClose')}</span>
          </button>
        </span>
      }
      description={t('skillsHelp')}
      testId="skill-picker"
      initialFocus="[data-skill]"
    >
      <div className="grid max-h-[60vh] gap-5 overflow-y-auto pe-1">
        {groups.map(({ agent, own }) => {
          const name = locale === 'ar' ? agent.nameAr : agent.nameEn;
          return (
            <section key={agent.id} aria-label={name}>
              <h3 className="flex items-center gap-2 font-semibold">
                <AgentAvatar
                  agent={{ id: agent.id, slug: agent.slug, colour: agent.colour, name }}
                  size="sm"
                />
                <bdi>{name}</bdi>
              </h3>
              <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                {own.map((skill) => {
                  const text = skillText(skill, locale);
                  return (
                    <li key={skill.key} className="grid">
                      <button
                        type="button"
                        data-skill={skill.key}
                        onClick={() => onChoose(skill)}
                        className="press rounded-control border border-line bg-surface p-3 text-start transition-[border-color,box-shadow] duration-200 hover:border-accent hover:shadow-card"
                      >
                        <span className="block text-sm font-semibold" dir="auto">
                          {text.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-mute" dir="auto">
                          {text.description}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </Dialog>
  );
}
