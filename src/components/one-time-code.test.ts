import { describe, expect, it } from 'vitest';

import {
  AutoSubmitGuard,
  isSixDigitCode,
  normaliseCodeInput,
  OTP_FIELD_ATTRIBUTES,
  reauthBody,
  toSubmittedCode,
} from './one-time-code';

describe('DEF-023 / ENH-002 one-time code input rules', () => {
  it('DEF-023 normalises Arabic-Indic and Persian digits, spaces and letter case', () => {
    expect(normaliseCodeInput('١٢٣ ٤٥٦')).toBe('123456');
    expect(normaliseCodeInput('۱۲۳۴۵۶')).toBe('123456');
    expect(normaliseCodeInput(' 123 456 ')).toBe('123456');
  });

  it('CR-017 code fields keep only digits (recovery codes are no longer used)', () => {
    expect(normaliseCodeInput('12a3-45')).toBe('12345');
    expect(normaliseCodeInput('AB12-CD34')).toBe('1234');
  });

  it('ENH-002 only exactly six digits count as a complete TOTP code', () => {
    expect(isSixDigitCode('123456')).toBe(true);
    expect(isSixDigitCode('12345')).toBe(false);
    expect(isSixDigitCode('1234567')).toBe(false);
    expect(isSixDigitCode('AB12-CD34')).toBe(false);
    expect(isSixDigitCode('1234-56')).toBe(false);
  });

  it('US-001 codes are sent as six Western digits', () => {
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
  });

  it('TC-333 CR-017 a re-authentication body always has the password, the method and the code', () => {
    const form = new FormData();
    form.set('password', 'pw');
    form.set('otp', '١٢٣ ٤٥٦');
    expect(reauthBody(form)).toBeNull(); // no method chosen yet: nothing is sent
    form.set('method', 'sms');
    expect(reauthBody(form)).toBeNull();
    form.set('method', 'email');
    expect(reauthBody(form)).toEqual({ password: 'pw', method: 'email', code: '123456' });
    form.set('method', 'totp');
    expect(reauthBody(form)).toEqual({ password: 'pw', method: 'totp', code: '123456' });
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
