'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';

import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { buttonClasses } from './button';
import { INPUT_INLINE, SELECT_INLINE } from './field';
import { useQueryUpdate } from './use-query-update';

export type FilterField =
  | {
      type: 'select';
      /** Search parameter name. */
      name: string;
      label: string;
      /** The "every …" choice, written as no parameter. */
      allLabel: string;
      options: readonly { value: string; label: string }[];
      value: string;
      testId?: string;
    }
  | {
      type: 'date';
      name: string;
      label: string;
      /** `YYYY-MM-DD` or ''. */
      value: string;
      testId?: string;
    };

const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/**
 * CR-012 (FR-105, design-system.md §8.2): one row of labelled filters above the content they scope. Filters apply at
 * once and are kept in the page address (not saved); "Clear filters" removes them. With two date fields `from` and
 * `to`, a "from" after "to" shows an error and nothing changes (US-071). The result count is announced in a polite
 * live region. Every field carries the no-autofill props (NFR-021).
 */
export function FilterBar({
  label,
  fields,
  resultText,
  rangeError,
  resetParams = [],
  testId,
}: {
  /** Accessible name of the group (e.g. "Filters"). */
  label: string;
  fields: readonly FilterField[];
  /** "12 rows" / «12 صفًا», announced after each change. */
  resultText: string;
  /** Shown when the `from` date is after the `to` date. */
  rangeError?: string;
  /** Parameters removed whenever a filter changes (e.g. a page cursor). */
  resetParams?: readonly string[];
  testId?: string;
}) {
  const t = useTranslations('ui');
  const id = useId();
  const { update, pending } = useQueryUpdate();
  const initial = Object.fromEntries(fields.map((f) => [f.name, f.value]));
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [invalid, setInvalid] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const key = JSON.stringify(initial);
  const [shownKey, setShownKey] = useState(key);

  // A new address (back button, a link, Clear filters) brings its values into the fields.
  if (shownKey !== key) {
    setShownKey(key);
    setValues(initial);
    setInvalid(false);
  }
  useEffect(() => () => (timer.current ? clearTimeout(timer.current) : undefined), []);

  const reset = Object.fromEntries(resetParams.map((p) => [p, null]));

  const apply = (next: Record<string, string>, delay: number) => {
    setValues(next);
    const from = next.from ?? '';
    const to = next.to ?? '';
    const badRange = Boolean(rangeError) && DATE.test(from) && DATE.test(to) && from > to;
    setInvalid(badRange);
    if (timer.current) clearTimeout(timer.current);
    if (badRange) return;
    // Dates are only sent once complete (a date field reports each typed part of the year).
    const incomplete = fields.some((f) => {
      const value = next[f.name] ?? '';
      return f.type === 'date' && value !== '' && !(DATE.test(value) && value >= '1970');
    });
    if (incomplete) return;
    const send = () =>
      update({ ...Object.fromEntries(fields.map((f) => [f.name, next[f.name] || null])), ...reset });
    if (delay > 0) timer.current = setTimeout(send, delay);
    else send();
  };

  const active = fields.some((f) => f.value !== '');
  const errorId = `${id}-range`;

  return (
    <form
      {...nonCredentialFormProps}
      role="search"
      aria-label={label}
      data-testid={testId}
      onSubmit={(event) => event.preventDefault()}
      className="flex flex-wrap items-end gap-3"
    >
      {fields.map((f) => {
        const fieldId = `${id}-${f.name}`;
        const dateInvalid = invalid && f.type === 'date' && (f.name === 'from' || f.name === 'to');
        return (
          <div key={f.name} className="flex min-w-0 flex-col text-sm font-medium">
            <label htmlFor={fieldId}>{f.label}</label>
            {f.type === 'select' ? (
              <select
                {...nonCredentialInputProps}
                id={fieldId}
                data-testid={f.testId}
                value={values[f.name] ?? ''}
                onChange={(event) => apply({ ...values, [f.name]: event.target.value }, 0)}
                className={`mt-1 max-w-full min-w-0 sm:max-w-64 ${SELECT_INLINE}`}
              >
                <option value="">{f.allLabel}</option>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                {...nonCredentialInputProps}
                id={fieldId}
                data-testid={f.testId}
                type="date"
                dir="ltr"
                value={values[f.name] ?? ''}
                aria-invalid={dateInvalid || undefined}
                aria-describedby={dateInvalid ? errorId : undefined}
                onChange={(event) => apply({ ...values, [f.name]: event.target.value }, 400)}
                className={`mt-1 ${INPUT_INLINE} ${dateInvalid ? 'border-err' : ''}`}
              />
            )}
          </div>
        );
      })}
      <button
        type="button"
        data-testid={testId ? `${testId}-clear` : undefined}
        disabled={!active && !invalid && fields.every((f) => (values[f.name] ?? '') === '')}
        onClick={() => {
          if (timer.current) clearTimeout(timer.current);
          setInvalid(false);
          setValues(Object.fromEntries(fields.map((f) => [f.name, ''])));
          update({ ...Object.fromEntries(fields.map((f) => [f.name, null])), ...reset });
        }}
        className={buttonClasses('ghost')}
      >
        {t('clearFilters')}
      </button>
      <p
        role="status"
        aria-live="polite"
        data-testid={testId ? `${testId}-count` : undefined}
        className={`ms-auto self-center text-sm text-mute ${pending ? 'opacity-60' : ''}`}
      >
        {resultText}
      </p>
      {invalid && rangeError ? (
        <p
          id={errorId}
          role="alert"
          data-testid={testId ? `${testId}-error` : undefined}
          className="basis-full text-sm text-err"
        >
          {rangeError}
        </p>
      ) : null}
    </form>
  );
}
