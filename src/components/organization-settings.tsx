'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { ORGANIZATION_NAME_MAX, organizationNameProblem } from '@/lib/account-name';
import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { FormMessage } from './form-message';
import { buttonClasses } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { HINT, INPUT, LABEL } from './ui/field';
import { useFormMessage } from './ui/toast';

/** CR-020 C2 (API-147, RULE-107, EC-222): the organization's name, for its owner and admins. */
export function OrganizationSettings({ initialName }: { initialName: string }) {
  const t = useTranslations('accounts');
  const tn = useTranslations('newAccount');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [name, setName] = useState(initialName);
  const [invalid, setInvalid] = useState(false);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = organizationNameProblem(name) !== null;
    setInvalid(problem);
    if (problem) return;
    setBusy(true);
    const res = await api<{ name: string }>(locale, '/account', { method: 'PATCH', body: { name } });
    setBusy(false);
    if (!res.ok) {
      if (res.problem.errors?.some((e) => e.field === 'name')) return setInvalid(true);
      return setMessage({ kind: 'error', text: res.problem.title });
    }
    setName(res.data.name);
    setMessage({ kind: 'success', text: t('organizationSaved') });
    router.refresh(); // the account menu
  }

  return (
    <section
      id="organization"
      aria-labelledby="organization-title"
      className={`${CARD} mt-6 scroll-mt-6 p-4 sm:p-5`}
    >
      <SectionTitle id="organization-title">{t('organizationTitle')}</SectionTitle>
      <form {...nonCredentialFormProps} onSubmit={onSubmit} noValidate className="mt-4">
        <label className={LABEL} htmlFor={`${id}-name`}>
          {tn('nameLabel')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${id}-name`}
          name="organizationName"
          type="text"
          dir="auto"
          maxLength={ORGANIZATION_NAME_MAX * 2}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setInvalid(false);
          }}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={`${id}-hint`}
          data-testid="organization-name-setting"
          className={`mt-1 max-w-sm ${INPUT}`}
        />
        <p id={`${id}-hint`} className={`mt-1 ${invalid ? 'text-sm text-err' : HINT}`} aria-live="polite">
          {invalid ? tn('nameInvalid') : t('organizationHint')}
        </p>
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        <button
          type="submit"
          disabled={busy}
          className={`mt-5 disabled:opacity-60 ${buttonClasses('primary')}`}
        >
          {t('save')}
        </button>
      </form>
    </section>
  );
}
