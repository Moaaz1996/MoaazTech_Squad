'use client';

import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';

import { nonCredentialInputProps } from '../form-fields';
import { toSubmittedCode } from '../one-time-code';
import { OneTimeCodeInput } from '../one-time-code-input';
import { HINT, INPUT, LABEL, LINK } from '../ui/field';

export type StaffCodeMethod = 'totp' | 'backup_code';

/**
 * CR-020 C3 (RULE-134, RULE-136): the second step of the staff sign-in: the authenticator app code, or one of the backup
 * codes when the phone is not there. There is no code by e-mail. `attempt` changes after a wrong code: the field is empty
 * and focused again.
 */
export function StaffCodeField({
  attempt,
  busy,
  focus,
}: {
  attempt: number;
  busy: boolean;
  focus?: boolean;
}) {
  const t = useTranslations('admin.code');
  const id = useId();
  const [method, setMethod] = useState<StaffCodeMethod>('totp');
  const other = method === 'totp' ? 'backup_code' : 'totp';
  const field = `mt-1 ${INPUT} text-base`;
  return (
    <div className="mt-4">
      <input {...nonCredentialInputProps} type="hidden" name="method" value={method} />
      <label className={LABEL} htmlFor={id}>
        {t(`${method}_label`)}
      </label>
      {method === 'totp' ? (
        <OneTimeCodeInput
          key={`totp-${attempt}`}
          id={id}
          busy={busy}
          focusOnMount={focus || attempt > 0}
          describedBy={`${id}-help`}
          className={field}
        />
      ) : (
        <input
          {...nonCredentialInputProps}
          key={`backup-${attempt}`}
          id={id}
          name="backupCode"
          type="text"
          dir="ltr"
          autoCapitalize="characters"
          spellCheck={false}
          required
          pattern="\s*[0-9A-Za-z]{5}[\s\-]?[0-9A-Za-z]{5}\s*"
          maxLength={14}
          readOnly={busy}
          aria-describedby={`${id}-help`}
          className={`${field} font-mono tracking-wider`}
        />
      )}
      <p id={`${id}-help`} className={HINT}>
        {t(`${method}_help`)}
      </p>
      <button
        type="button"
        className={`mt-2 text-sm ${LINK}`}
        onClick={() => setMethod(other)}
        disabled={busy}
      >
        {t(`use_${other}`)}
      </button>
    </div>
  );
}

/** `method` and `code` of the form, as API-199 and API-201 take them. */
export function staffCodeOf(form: FormData): { method: StaffCodeMethod; code: string } {
  if (form.get('method') === 'backup_code') {
    const code = String(form.get('backupCode') ?? '')
      .trim()
      .replace(/\s+/gu, '-');
    return { method: 'backup_code', code };
  }
  return { method: 'totp', code: toSubmittedCode(String(form.get('otp') ?? '')) };
}
