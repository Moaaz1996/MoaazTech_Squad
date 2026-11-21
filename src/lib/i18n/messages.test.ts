import { describe, expect, it } from 'vitest';

import { ERROR_CODES } from '../error-codes';
import { messagesFor } from './messages';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    v !== null && typeof v === 'object' ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe('message catalogs (NFR-010)', () => {
  it('US-050 Arabic and English have exactly the same keys', () => {
    expect(keys(messagesFor('ar')).sort()).toEqual(keys(messagesFor('en')).sort());
  });

  it('every API error code has a title in both languages', () => {
    for (const locale of ['ar', 'en'] as const) {
      const errors: Record<string, string> = messagesFor(locale).errors;
      for (const code of ERROR_CODES) expect(errors[code], `${locale}:${code}`).toMatch(/\S/);
      expect(Object.keys(errors).sort()).toEqual([...ERROR_CODES].sort());
    }
  });

  it('Arabic strings are written in Arabic script', () => {
    expect(messagesFor('ar').shell.welcomeTitle).toMatch(/[؀-ۿ]/);
    expect(messagesFor('ar').errors.INTERNAL_ERROR).toMatch(/[؀-ۿ]/);
  });
});
