'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { nonCredentialInputProps } from '../form-fields';
import { Button } from '../ui/button';
import { HINT, INPUT, LABEL } from '../ui/field';

/** API `CatalogueSkill` (RULE-164). */
export interface SkillDraft {
  key: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  hintEn: string;
  hintAr: string;
  method: string;
}

export const MAX_SKILLS = 6;
const TEXTS = [
  ['nameEn', 60],
  ['nameAr', 60],
  ['descriptionEn', 200],
  ['descriptionAr', 200],
  ['hintEn', 300],
  ['hintAr', 300],
] as const;

/** A short fixed name for a new skill, from its English name; customers' messages point to it. */
export function skillKey(name: string, taken: string[]): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 36)
      .replace(/-+$/, '') || 'skill';
  let key = base;
  for (let n = 2; taken.includes(key); n += 1) key = `${base}-${n}`;
  return key;
}

export const emptySkill = (): SkillDraft => ({
  key: '',
  nameEn: '',
  nameAr: '',
  descriptionEn: '',
  descriptionAr: '',
  hintEn: '',
  hintAr: '',
  method: '',
});

/** US-161: the prepared tasks of an agent, part of its draft. Customers see everything except the method. */
export function SkillsEditor({
  skills,
  onChange,
}: {
  skills: SkillDraft[];
  onChange: (skills: SkillDraft[]) => void;
}) {
  const t = useTranslations('admin.agents');
  const id = useId();
  const set = (index: number, values: Partial<SkillDraft>) =>
    onChange(skills.map((s, i) => (i === index ? { ...s, ...values } : s)));
  return (
    <fieldset data-testid="skills-editor">
      <legend className={LABEL}>{t('skills')}</legend>
      <p className={HINT}>{t('skillsHelp', { max: MAX_SKILLS })}</p>
      <div className="mt-2 grid gap-2">
        {skills.map((skill, i) => (
          <details
            key={i}
            open={skill.key === '' || undefined}
            className="rounded-control border border-line p-3"
          >
            <summary className="cursor-pointer font-medium">
              <bdi>{skill.nameEn || t('skillNew')}</bdi>
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {TEXTS.map(([name, max]) => (
                <label key={name} className={LABEL}>
                  {t(`skill_${name}`)}
                  <input
                    {...nonCredentialInputProps}
                    required
                    maxLength={max}
                    dir="auto"
                    value={skill[name]}
                    onChange={(e) => set(i, { [name]: e.target.value })}
                    className={`mt-1 ${INPUT}`}
                  />
                </label>
              ))}
              <div className="sm:col-span-2">
                <label className={LABEL} htmlFor={`${id}-method-${i}`}>
                  {t('skill_method')}
                </label>
                <textarea
                  {...nonCredentialInputProps}
                  id={`${id}-method-${i}`}
                  required
                  rows={6}
                  maxLength={4000}
                  dir="auto"
                  value={skill.method}
                  aria-describedby={`${id}-method-hint-${i}`}
                  onChange={(e) => set(i, { method: e.target.value })}
                  className={`mt-1 ${INPUT}`}
                />
                <p id={`${id}-method-hint-${i}`} className={HINT}>
                  {t('skillMethodHelp')}
                </p>
              </div>
            </div>
            <Button
              variant="danger"
              size="xs"
              className="mt-3"
              onClick={() => onChange(skills.filter((_, n) => n !== i))}
            >
              {t('skillRemove')}
              <span className="sr-only">: {skill.nameEn}</span>
            </Button>
          </details>
        ))}
      </div>
      {skills.length < MAX_SKILLS ? (
        <Button
          variant="secondary"
          size="sm"
          className="mt-2"
          onClick={() => onChange([...skills, emptySkill()])}
        >
          {t('skillAdd')}
        </Button>
      ) : null}
    </fieldset>
  );
}
