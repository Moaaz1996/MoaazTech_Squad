'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';

import { INPUT, LABEL } from './field';
import { Icon } from './icons';

/**
 * Every password field of the user app and the portal: the label, the field and the eye that shows or hides what
 * was typed (owner, 2026-12-25). It starts hidden and hides again when the form is sent. While it is shown, the
 * browser gets no spelling or capital letter help, so the text is not sent to a spelling service.
 */
export function PasswordField({
  label,
  id,
  className = 'mt-3',
  width = '',
  ...input
}: {
  label: string;
  autoComplete: 'current-password' | 'new-password';
  /** Space around the whole field. */
  className?: string;
  /** Greatest width of the input, for example `max-w-xs`. */
  width?: string;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'className'>) {
  const t = useTranslations('ui');
  const ownId = useId();
  const fieldId = id ?? ownId;
  const ref = useRef<HTMLInputElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const form = ref.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener('submit', hide);
    return () => form.removeEventListener('submit', hide);
  }, []);

  return (
    <div className={className}>
      <label htmlFor={fieldId} className={LABEL}>
        {label}
      </label>
      <div className={`relative mt-1 ${width}`.trim()}>
        <input
          {...input}
          ref={ref}
          id={fieldId}
          type={shown ? 'text' : 'password'}
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          className={`${INPUT} pe-12 text-base`}
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={t(shown ? 'hidePassword' : 'showPassword')}
          aria-controls={fieldId}
          className="absolute inset-y-0 end-0 flex w-11 items-center justify-center rounded-control text-mute hover:text-ink"
        >
          <Icon name={shown ? 'eyeOff' : 'eye'} />
        </button>
      </div>
    </div>
  );
}
