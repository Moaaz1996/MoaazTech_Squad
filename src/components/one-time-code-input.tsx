'use client';

import { useEffect, useRef, useState } from 'react';

import { AutoSubmitGuard, isSixDigitCode, normaliseCodeInput, OTP_FIELD_ATTRIBUTES } from './one-time-code';

/**
 * The one field for a 6-digit code: an e-mailed code or an authenticator app code (DEF-023, ENH-002, CR-017; rules
 * in `./one-time-code`). Submitted under the name `otp`. Controlled, so the browser cannot leave another value in
 * it, and it starts empty every time it is mounted: callers give it a new `key` after a wrong code, which clears
 * it, and pass `focusOnMount` to put the cursor back in it.
 *
 * With six digits (typed or pasted; spaces and Arabic-Indic digits allowed) it submits its form once, with
 * `requestSubmit()` and only when the whole form is valid (a re-authentication form still needs the password),
 * so the form's own submit handler, rate limits and lockout apply unchanged.
 */
export function OneTimeCodeInput({
  id,
  busy = false,
  focusOnMount = false,
  className,
  describedBy,
}: {
  id?: string;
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
    const ready = isSixDigitCode(value) && form.checkValidity();
    if (guard.current.shouldSubmit(ready ? value : '', busy)) form.requestSubmit();
  }, [value, busy]);

  return (
    <input
      {...OTP_FIELD_ATTRIBUTES}
      ref={ref}
      id={id}
      name="otp"
      value={value}
      onChange={(e) => setValue(normaliseCodeInput(e.target.value))}
      inputMode="numeric"
      pattern="[0-9]{6}"
      maxLength={12}
      required
      readOnly={busy}
      aria-busy={busy || undefined}
      aria-describedby={describedBy}
      className={className}
      dir="ltr"
    />
  );
}
