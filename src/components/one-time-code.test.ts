import { describe, expect, it } from 'vitest';

import {
  AutoSubmitGuard,
  isSixDigitCode,
  normaliseCodeInput,
  OTP_FIELD_ATTRIBUTES,
  toSubmittedCode,
} from './one-time-code';

describe('DEF-023 / ENH-002 one-time code input rules', () => {
  it('DEF-023 normalises Arabic-Indic and Persian digits, spaces and letter case', () => {
    expect(normaliseCodeInput('١٢٣ ٤٥٦', 'totp')).toBe('123456');
    expect(normaliseCodeInput('۱۲۳۴۵۶', 'totp')).toBe('123456');
    expect(normaliseCodeInput(' 123 456 ', 'totp')).toBe('123456');
    expect(normaliseCodeInput('ab12-cd34', 'any')).toBe('AB12-CD34');
    expect(normaliseCodeInput(' ab12 cd34 ', 'recovery')).toBe('AB12CD34');
  });

  it('DEF-023 TOTP-only fields keep only digits; mixed fields keep recovery code characters', () => {
    expect(normaliseCodeInput('12a3-45', 'totp')).toBe('12345');
    expect(normaliseCodeInput('12a3-45', 'any')).toBe('12A3-45');
  });

  it('ENH-002 only exactly six digits count as a complete TOTP code', () => {
    expect(isSixDigitCode('123456')).toBe(true);
    expect(isSixDigitCode('12345')).toBe(false);
    expect(isSixDigitCode('1234567')).toBe(false);
    expect(isSixDigitCode('AB12-CD34')).toBe(false);
    expect(isSixDigitCode('1234-56')).toBe(false);
  });

  it('US-001 recovery codes are sent as XXXX-XXXX, TOTP codes as six digits', () => {
    expect(toSubmittedCode('ab12cd34')).toBe('AB12-CD34');
    expect(toSubmittedCode('AB12-CD34')).toBe('AB12-CD34');
    expect(toSubmittedCode('١٢٣٤٥٦')).toBe('123456');
    expect(toSubmittedCode(' 12 34 56 ')).toBe('123456');
  });

  it('ENH-002 auto-submit fires once per complete code, never on partial input or while submitting', () => {
    const guard = new AutoSubmitGuard();
    expect(guard.shouldSubmit('1', false)).toBe(false);
    expect(guard.shouldSubmit('12345', false)).toBe(false);
    expect(guard.shouldSubmit('123456', true)).toBe(false); // busy
    expect(guard.shouldSubmit('123456', false)).toBe(true);
    expect(guard.shouldSubmit('123456', false)).toBe(false); // no double submit (re-render, Strict Mode)
    expect(guard.shouldSubmit('12345', false)).toBe(false); // edited
    expect(guard.shouldSubmit('123456', false)).toBe(true); // typed again on purpose
    expect(guard.shouldSubmit('AB12-CD34', false)).toBe(false); // recovery codes use the button
  });

  it('ENH-002 recovery mode never auto-submits', () => {
    const guard = new AutoSubmitGuard();
    expect(guard.shouldSubmit('123456', false, 'recovery')).toBe(false);
  });

  it('DEF-023 the field attributes say "one-time code", numeric keypad, text type and no password manager', () => {
    expect(OTP_FIELD_ATTRIBUTES).toMatchObject({
      type: 'text',
      autoComplete: 'one-time-code',
      'data-1p-ignore': 'true',
      'data-lpignore': 'true',
      'data-bwignore': 'true',
      'data-form-type': 'other',
    });
  });
});
