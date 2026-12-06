'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import { displayNameProblem, normaliseDisplayName } from '@/lib/display-name';
import type { Locale } from '@/lib/i18n/config';

import { api } from './api-client';
import { FormMessage } from './form-message';
import { nonCredentialFormProps, nonCredentialInputProps } from './form-fields';
import { buttonClasses } from './ui/button';
import { CARD, SectionTitle } from './ui/card';
import { HINT, INPUT, LABEL } from './ui/field';
import { useFormMessage } from './ui/toast';

/**
 * CR-012 Settings → Profile (FR-102, US-065, RULE-081; design-system.md §7.3): the owner's display name, saved with
 * API-113, and the e-mail, read-only. The name is checked here with the same rules as the server (trimmed, NFC,
 * 1–60 characters, no control or direction characters); an empty name clears it and the e-mail is shown again.
 * After a save the signed-in shell is rendered again, so the profile menu shows the new name at once.
 */
export function ProfileSettings({ email, initialName }: { email: string; initialName: string | null }) {
  const t = useTranslations('profile');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(initialName ?? '');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [message, setMessage] = useFormMessage<{ kind: 'error' | 'success'; text: string }>();
  const [busy, setBusy] = useState(false);

  function check(raw: string): string | null {
    const name = normaliseDisplayName(raw);
    const problem = name ? displayNameProblem(name) : null;
    return problem ? t(problem) : null;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const error = check(value);
    setFieldError(error);
    if (error) return;
    setBusy(true);
    const res = await api<{ displayName: string | null }>(locale, '/me', {
      method: 'PATCH',
      body: { displayName: value },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.problem.errors?.some((e) => e.field === 'displayName'))
        return setFieldError(t('invalidCharacters'));
      return setMessage({ kind: 'error', text: res.problem.title });
    }
    setValue(res.data.displayName ?? '');
    setMessage({ kind: 'success', text: res.data.displayName ? t('saved') : t('cleared') });
    router.refresh(); // the profile menu, avatar and folded-menu tooltip
  }

  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  return (
    <section id="profile" aria-labelledby="profile-title" className={`${CARD} scroll-mt-6 p-4 sm:p-5`}>
      <SectionTitle id="profile-title">{t('title')}</SectionTitle>
      <p className={`mt-1 ${HINT}`}>{t('hint')}</p>
      <form {...nonCredentialFormProps} onSubmit={onSubmit} noValidate className="mt-4">
        <label className={LABEL} htmlFor={`${id}-name`}>
          {t('nameLabel')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${id}-name`}
          name="displayName"
          type="text"
          dir="auto"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (fieldError) setFieldError(check(e.target.value));
          }}
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? `${errorId} ${hintId}` : hintId}
          data-testid="display-name-input"
          className={`mt-1 max-w-sm ${INPUT}`}
        />
        <p id={hintId} className={`mt-1 ${HINT}`}>
          {t('nameHint')}
        </p>
        {fieldError ? (
          <p id={errorId} role="alert" className="mt-2 text-sm text-err" data-testid="display-name-error">
            {fieldError}
          </p>
        ) : null}

        <p className={`mt-4 ${LABEL}`}>{t('emailLabel')}</p>
        <p className="mt-1 text-sm" data-testid="profile-email">
          <bdi dir="ltr">{email}</bdi>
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
