'use client';

import { useEffect, useRef } from 'react';

import { nonCredentialInputProps } from './form-fields';

/** One backup code (RULE-136), as saved or typed: any case, with a dash, a space or nothing in the middle. Never sent by itself. */
export function BackupCodeInput({
  id,
  busy,
  focusOnMount = false,
  describedBy,
  className,
}: {
  id: string;
  busy: boolean;
  focusOnMount?: boolean;
  describedBy?: string;
  className: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusOnMount) ref.current?.focus();
  }, [focusOnMount]);
  return (
    <input
      {...nonCredentialInputProps}
      ref={ref}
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
      aria-describedby={describedBy}
      className={`${className} font-mono tracking-wider`}
    />
  );
}
