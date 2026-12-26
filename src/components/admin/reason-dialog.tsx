'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useId, useState, type FormEvent, type ReactNode } from 'react';

import type { Locale } from '@/lib/i18n/config';

import { api, type Problem } from '../api-client';
import { nonCredentialFormProps, nonCredentialInputProps } from '../form-fields';
import { FormMessage } from '../form-message';
import { Button } from '../ui/button';
import { Dialog } from '../ui/dialog';
import { HINT, INPUT, LABEL } from '../ui/field';
import { StaffReauthForm } from './staff-reauth-form';
import { useSingleRun } from './use-single-run';

/** RULE-117: the reason of a change, for the audit log. */
export function ReasonField({ rows = 2 }: { rows?: number }) {
  const t = useTranslations('admin.reason');
  const id = useId();
  return (
    <>
      <label className={LABEL} htmlFor={id}>
        {t('label')}
      </label>
      <textarea
        {...nonCredentialInputProps}
        id={id}
        name="reason"
        required
        maxLength={500}
        rows={rows}
        dir="auto"
        aria-describedby={`${id}-hint`}
        className={`mt-1 ${INPUT}`}
      />
      <p id={`${id}-hint`} className={HINT}>
        {t('help')}
      </p>
    </>
  );
}

export const reasonOf = (form: FormData) => String(form.get('reason') ?? '').trim();

export interface StaffStep {
  title: string;
  help?: ReactNode;
  confirm: string;
  danger?: boolean;
  /** Only ask "are you sure": plans and their discounts (RULE-163). `request` gets an empty reason. */
  noReason?: boolean;
  /** Ask for the password and the app code after the reason (RULE-117). */
  reauth?: boolean;
  request: (reason: string) => {
    path: string;
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE';
    body?: unknown;
    headers?: Record<string, string>;
  };
  onDone: () => void;
  /** After a refusal, with its code. The dialog shows the text itself. */
  onProblem?: (code: string) => void;
}

const problemText = ({ title, detail }: Problem) => (detail ? `${title} ${detail}` : title);

/** One change by the staff: what it does, the reason, and when needed the password and app code once more. */
export function ReasonDialog({ step, onClose }: { step: StaffStep | null; onClose: () => void }) {
  const t = useTranslations('admin.reason');
  const locale = useLocale() as Locale;
  const id = useId();
  const [reason, setReason] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useSingleRun();
  const [shown, setShown] = useState(step);
  if (shown !== step) {
    setShown(step);
    setReason(null);
    setError(null);
  }

  async function send(why: string, token?: string): Promise<string | undefined> {
    if (!step) return undefined;
    const { path, method, body, headers } = step.request(why);
    const res = await api(locale, path, {
      method,
      headers: { ...headers, ...(token ? { 'X-Reauth-Token': token } : {}) },
      ...(body === undefined ? {} : { body }),
    });
    if (!res.ok) {
      step.onProblem?.(res.problem.code);
      return problemText(res.problem);
    }
    onClose();
    step.onDone();
    return undefined;
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const why = reasonOf(new FormData(event.currentTarget));
    if (step?.reauth) return setReason(why);
    void run(async () => {
      setError(null);
      setError((await send(why)) ?? null);
    });
  }

  const proves = reason !== null;
  return (
    <Dialog
      open={step !== null}
      onClose={onClose}
      title={step ? (proves ? t('confirmTitle') : step.title) : ''}
      description={step ? (proves ? t('confirmHelp') : step.help) : undefined}
      size="sm"
      testId="reason-dialog"
      footer={
        step && !proves ? (
          <>
            <Button variant="secondary" disabled={busy} onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button
              type="submit"
              form={`${id}-form`}
              variant={step.danger ? 'danger-solid' : 'primary'}
              loading={busy}
              data-testid="reason-confirm"
            >
              {step.confirm}
            </Button>
          </>
        ) : undefined
      }
    >
      {proves ? (
        <StaffReauthForm onConfirmed={(token) => send(reason, token)} onCancel={onClose} />
      ) : (
        <form {...nonCredentialFormProps} id={`${id}-form`} onSubmit={onSubmit}>
          {step?.noReason ? null : <ReasonField />}
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        </form>
      )}
    </Dialog>
  );
}
