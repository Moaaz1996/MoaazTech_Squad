'use client';

import { useEffect, useRef, useState } from 'react';

import {
  AutoSubmitGuard,
  isSixDigitCode,
  normaliseCodeInput,
  OTP_FIELD_ATTRIBUTES,
  type CodeMode,
} from './one-time-code';

const PATTERN: Record<CodeMode, string> = {
  totp: '[0-9]{6}',
  any: '[0-9]{6}|[A-Z0-9]{4}-?[A-Z0-9]{4}',
  recovery: '[A-Z0-9]{4}-?[A-Z0-9]{4}',
};

/**
 * The one field for an authenticator (TOTP) or recovery code (DEF-023, ENH-002; rules in `./one-time-code`).
 * Submitted under the name `otp`. Controlled, so the browser cannot leave another value in it, and it starts
 * empty every time it is mounted: callers give it a new `key` after a wrong code, which clears it, and pass
 * `focusOnMount` to put the cursor back in it.
 *
 * With six digits (typed or pasted; spaces and Arabic-Indic digits allowed) it submits its form once, with
 * `requestSubmit()` and only when the whole form is valid (a re-authentication form still needs the password),
 * so the form's own submit handler, rate limits and lockout apply unchanged. Recovery codes use the button.
 */
export function OneTimeCodeInput({
  id,
  mode = 'totp',
  busy = false,
  focusOnMount = false,
  className,
  describedBy,
}: {
  id?: string;
  mode?: CodeMode;
  /** True while the form is being submitted: the field is read-only and nothing is auto-submitted. */
  busy?: boolean;
  focusOnMount?: boolean;
  className?: string;
  describedBy?: string;
}) {
  const [value, setValue] = useState('');
  const ref = useRef<HTMLInputElement>(null);
  const guard = useRef(new AutoSubmitGuard());

  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const ready = mode !== 'recovery' && isSixDigitCode(value) && form.checkValidity();
    if (guard.current.shouldSubmit(ready ? value : '', busy, mode)) form.requestSubmit();
  }, [value, busy, mode]);

  return (
    <input
      {...OTP_FIELD_ATTRIBUTES}
      ref={ref}
      id={id}
      name="otp"
      value={value}
      onChange={(e) => setValue(normaliseCodeInput(e.target.value, mode))}
      inputMode={mode === 'recovery' ? 'text' : 'numeric'}
      pattern={PATTERN[mode]}
      maxLength={mode === 'totp' ? 12 : 16}
      required
      readOnly={busy}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
      className={className}
      dir="ltr"
    />
  );
}
