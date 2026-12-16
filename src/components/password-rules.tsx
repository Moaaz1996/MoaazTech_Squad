'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import {
  PASSWORD_REASONS,
  PASSWORD_RULES,
  passwordRuleReasons,
  passwordRuleStatus,
  type PasswordReason,
} from '@/lib/password-policy';

/**
 * CR-018 RULE-098 (US-101, FR-117; owner decision B): the rules list under every new-password field (change
 * password, the forced change, forgot password). One rule definition, `src/lib/password-policy.ts`, is used here and
 * by the server, so the list and the server's `reasons` always agree. The owner's exact texts (CR-018 §3.5 L1..L6)
 * are in `messages/{ar,en}.json` → `passwordRules`. Each line shows met / not met and changes while typing, pasting
 * or deleting; a polite live region announces "n of 6 password rules met" when the count changes (NFR-010).
 */

/** State of the new-password and confirm fields; `ready` = every rule met and the confirm value equal (RULE-098). */
export function useNewPassword() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [confirmTouched, setConfirmTouched] = useState(false);
  const ready = passwordRuleReasons(password, confirm).length === 0;
  return {
    password,
    confirm,
    confirmTouched,
    ready,
    onPassword: (value: string) => setPassword(value),
    onConfirm: (value: string) => {
      setConfirm(value);
      setConfirmTouched(true);
    },
    reset: () => {
      setPassword('');
      setConfirm('');
      setConfirmTouched(false);
    },
  };
}

export function PasswordRulesList({ id, password }: { id: string; password: string }) {
  const t = useTranslations('passwordRules');
  const status = passwordRuleStatus(password);
  const met = PASSWORD_RULES.filter((r) => status[r.id]).length;
  return (
    <div className="mt-2" data-testid="password-rules">
      <p id={`${id}-title`} className="text-xs font-medium text-ink">
        {t('title')}
      </p>
      <ul id={id} aria-labelledby={`${id}-title`} className="mt-1 space-y-0.5 text-xs">
        {PASSWORD_RULES.map((rule) => {
          const ok = status[rule.id];
          return (
            <li
              key={rule.id}
              data-testid={`password-rule-${rule.id}`}
              data-met={ok ? 'true' : 'false'}
              className={`flex items-start gap-1.5 ${ok ? 'text-ok' : 'text-mute'}`}
            >
              <span aria-hidden="true" className="w-3 shrink-0 text-center font-bold">
                {ok ? '✓' : '•'}
              </span>
              <span>
                {t(rule.id)}
                <span className="sr-only"> ({ok ? t('met') : t('notMet')})</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="sr-only" aria-live="polite" data-testid="password-rules-status">
        {t('status', { met, total: PASSWORD_RULES.length })}
      </p>
    </div>
  );
}

/** "Please confirm the password." / "The passwords do not match." under the confirm field, once it was typed in. */
export function ConfirmPasswordHint({
  id,
  password,
  confirm,
  touched,
}: {
  id: string;
  password: string;
  confirm: string;
  touched: boolean;
}) {
  const t = useTranslations('passwordRules');
  const message =
    !touched || confirm === password
      ? null
      : confirm.length === 0
        ? t('confirmRequired')
        : t('reason_confirm_mismatch');
  return (
    <p id={id} className="mt-1 min-h-4 text-xs text-err" aria-live="polite" data-testid="confirm-hint">
      {message}
    </p>
  );
}

/** Every reason the server gave (PASSWORD_TOO_WEAK), in the documented order, in the UI language. */
export function PasswordReasons({ reasons }: { reasons: string[] }) {
  const t = useTranslations('passwordRules');
  const known = PASSWORD_REASONS.filter((r) => reasons.includes(r));
  if (known.length === 0) return null;
  return (
    <ul className="mt-2 list-inside list-disc text-sm text-err" data-testid="password-reasons" role="alert">
      {known.map((r: PasswordReason) => (
        <li key={r}>{t(`reason_${r}`)}</li>
      ))}
    </ul>
  );
}
