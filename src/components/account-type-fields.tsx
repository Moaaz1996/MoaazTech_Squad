'use client';

import { useTranslations } from 'next-intl';
import { useId } from 'react';

import { ORGANIZATION_NAME_MAX } from '@/lib/account-name';

import { nonCredentialInputProps } from './form-fields';
import { HINT, INPUT, LABEL } from './ui/field';

export type AccountChoice = 'individual' | 'organization';

/** CR-020 C2 (US-103, US-106; RULE-100, RULE-101): the type of a new account and, for an organization, its name. */
export function AccountTypeFields({
  type,
  onType,
  name,
  onName,
  error,
  individualTaken = false,
}: {
  type: AccountChoice;
  onType: (type: AccountChoice) => void;
  name: string;
  onName: (name: string) => void;
  error: string | null;
  /** The login already has its one individual account (EC-171). */
  individualTaken?: boolean;
}) {
  const t = useTranslations('newAccount');
  const id = useId();
  return (
    <>
      <fieldset>
        <legend className={LABEL}>{t('typeLabel')}</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {(['individual', 'organization'] as const).map((value) => {
            const taken = value === 'individual' && individualTaken;
            return (
              <label
                key={value}
                className="flex cursor-pointer items-start gap-2.5 rounded-control border border-line bg-bg p-3 has-checked:border-accent has-checked:bg-accent-soft has-disabled:cursor-not-allowed has-disabled:opacity-60"
              >
                <input
                  {...nonCredentialInputProps}
                  type="radio"
                  name="accountType"
                  value={value}
                  checked={type === value}
                  disabled={taken}
                  onChange={() => onType(value)}
                  className="mt-1 accent-accent"
                  data-testid={`account-type-${value}`}
                />
                <span>
                  <span className="block text-sm font-semibold">{t(value)}</span>
                  <span className="block text-xs text-mute">
                    {taken ? t('individualTaken') : t(`${value}Hint`)}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {type === 'organization' ? (
        <div className="mt-4">
          <label className={LABEL} htmlFor={`${id}-name`}>
            {t('nameLabel')}
          </label>
          <input
            {...nonCredentialInputProps}
            id={`${id}-name`}
            name="organizationName"
            type="text"
            dir="auto"
            required
            maxLength={ORGANIZATION_NAME_MAX * 2}
            value={name}
            onChange={(e) => onName(e.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-hint`}
            className={`mt-1 ${INPUT} text-base`}
            data-testid="organization-name"
          />
          <p id={`${id}-hint`} className={`mt-1 ${error ? 'text-sm text-err' : HINT}`} aria-live="polite">
            {error ?? t('nameHint')}
          </p>
        </div>
      ) : null}
    </>
  );
}
