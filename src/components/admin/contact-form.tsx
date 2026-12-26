'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { CARD, SectionTitle } from '../ui/card';
import { HINT, INPUT, LABEL } from '../ui/field';
import { useSingleRun } from './use-single-run';

/** CR-031 (API-227; RULE-162): empty means that the landing page shows no contact. No reason is asked. */
export function ContactForm({ email, canChange }: { email: string | null; canChange: boolean }) {
  const t = useTranslations('admin.settings');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(email ?? '');
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busy, run] = useSingleRun();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      setMessage(null);
      const contactEmail = value.trim() || null;
      const res = await api(locale, '/admin/settings', { method: 'PATCH', body: { contactEmail } });
      if (!res.ok) {
        const wrong = res.problem.code === 'VALIDATION_FAILED';
        return setMessage({ kind: 'error', text: wrong ? t('contactWrong') : res.problem.title });
      }
      setValue(contactEmail ?? '');
      setMessage({ kind: 'success', text: t(contactEmail ? 'contactSaved' : 'contactRemoved') });
      router.refresh();
    });
  }

  return (
    <section
      className={`${CARD} max-w-2xl p-4 sm:p-5`}
      aria-labelledby={`${id}-title`}
      data-testid="contact-settings"
    >
      <SectionTitle id={`${id}-title`}>{t('contactTitle')}</SectionTitle>
      <form {...nonCredentialFormProps} onSubmit={onSubmit} className="mt-4">
        <label className={LABEL} htmlFor={`${id}-address`}>
          {t('contactEmail')}
        </label>
        <input
          {...nonCredentialInputProps}
          id={`${id}-address`}
          name="contactAddress"
          type="email"
          dir="ltr"
          maxLength={254}
          disabled={!canChange}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-describedby={`${id}-address-hint`}
          className={`mt-1 ${INPUT}`}
        />
        <p id={`${id}-address-hint`} className={HINT}>
          {t('contactEmailHelp')}
        </p>
        {canChange ? null : <p className={`mt-5 ${HINT}`}>{t('ownerOnly')}</p>}
        {message ? <FormMessage kind={message.kind}>{message.text}</FormMessage> : null}
        {canChange ? (
          <Button type="submit" className="mt-5" loading={busy}>
            {t('save')}
          </Button>
        ) : null}
      </form>
    </section>
  );
}
