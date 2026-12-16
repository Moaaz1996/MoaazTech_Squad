'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';

import { DELETE_CATEGORIES, orderedCategories, type DeleteCategory } from '@/lib/delete-categories';

import { nonCredentialInputProps } from './form-fields';

/**
 * CR-017 RULE-093 (TC-348): one tick box per category of "Delete everything" with what it removes, and "Select all"
 * (mixed while some are ticked). Nothing is ticked when the dialog opens (owner decision 2026-12-15). The account,
 * e-mail address, password and sign-in settings have no box: they can never be removed this way.
 */
export function DeleteCategoriesPicker({
  selected,
  onChange,
  disabled,
}: {
  selected: readonly DeleteCategory[];
  onChange: (next: DeleteCategory[]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('privacyCentre');
  const ids = useId();
  const all = selected.length === DELETE_CATEGORIES.length;
  const some = selected.length > 0 && !all;
  const selectAll = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = some;
  }, [some]);

  const toggle = (category: DeleteCategory, on: boolean) =>
    onChange(orderedCategories(on ? [...selected, category] : selected.filter((c) => c !== category)));

  return (
    <fieldset className="mt-3" data-testid="delete-categories">
      <legend className="text-sm font-medium">{t('chooseLegend')}</legend>
      <label className="mt-3 flex items-center gap-2 rounded-control border border-line p-3 font-semibold">
        <input
          {...nonCredentialInputProps}
          ref={selectAll}
          type="checkbox"
          name="selectAll"
          className="h-4 w-4 accent-accent"
          checked={all}
          disabled={disabled}
          onChange={(e) => onChange(e.currentTarget.checked ? [...DELETE_CATEGORIES] : [])}
          data-testid="delete-select-all"
        />
        {t('selectAll')}
      </label>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {DELETE_CATEGORIES.map((category) => (
          <li key={category}>
            <label className="flex h-full items-start gap-2 rounded-control border border-line p-3 text-sm">
              <input
                {...nonCredentialInputProps}
                type="checkbox"
                name="categories"
                value={category}
                className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
                checked={selected.includes(category)}
                disabled={disabled}
                onChange={(e) => toggle(category, e.currentTarget.checked)}
                aria-describedby={`${ids}-${category}`}
                data-testid={`delete-category-${category}`}
              />
              <span>
                <span className="block font-medium">{t(`category_${category}`)}</span>
                <span id={`${ids}-${category}`} className="block text-mute">
                  {t(`categoryHelp_${category}`)}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-mute">{t('neverRemoved')}</p>
    </fieldset>
  );
}

/**
 * CR-017 RULE-093, EC-147, EC-150: what will be removed (with the effects on data that stays) and what stays, shown
 * before the confirmation phrase. A ready export that still holds removed data is named; a pending one is cancelled.
 */
export function DeleteSummary({
  selected,
  readyExport,
  pendingExport,
}: {
  selected: readonly DeleteCategory[];
  readyExport: boolean;
  pendingExport: boolean;
}) {
  const t = useTranslations('privacyCentre');
  const ids = useId();
  const kept = DELETE_CATEGORIES.filter((c) => !selected.includes(c));
  const effect = (c: DeleteCategory): string | null => {
    if (c === 'agents')
      return t(selected.includes('knowledge') ? 'effect_agentsWithKnowledge' : 'effect_agents');
    if (c === 'reports_tracking' && selected.includes('notifications')) return null;
    return t.has(`effect_${c}`) ? t(`effect_${c}`) : null;
  };
  return (
    <section
      aria-labelledby={`${ids}-summary`}
      aria-live="polite"
      className="mt-4 rounded-control border border-line bg-bg p-3 text-sm"
      data-testid="delete-summary"
    >
      <h4 id={`${ids}-summary`} className="font-semibold">
        {t('summaryTitle')}
      </h4>
      {selected.length === 0 ? (
        <p className="mt-2 text-mute" data-testid="delete-nothing-chosen">
          {t('nothingChosen')}
        </p>
      ) : (
        <>
          <h5 className="mt-2 font-semibold text-err">{t('willRemove')}</h5>
          <ul className="mt-1 list-disc space-y-1 ps-5" data-testid="delete-will-remove">
            {selected.map((c) => (
              <li key={c} data-category={c}>
                <span className="font-medium">{t(`category_${c}`)}</span>
                {effect(c) ? <span className="block text-mute">{effect(c)}</span> : null}
              </li>
            ))}
          </ul>
          <h5 className="mt-3 font-semibold">{t('willStay')}</h5>
          <ul className="mt-1 list-disc space-y-1 ps-5" data-testid="delete-will-stay">
            {kept.map((c) => (
              <li key={c} data-category={c}>
                {t(`category_${c}`)}
              </li>
            ))}
            <li>{t('alwaysStays')}</li>
          </ul>
          {pendingExport ? <p className="mt-3">{t('pendingExportNote')}</p> : null}
          {readyExport && !selected.includes('exports') ? (
            <p className="mt-3 rounded-control bg-err-bg p-2 text-err" data-testid="delete-export-warning">
              {t('readyExportWarning')}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
