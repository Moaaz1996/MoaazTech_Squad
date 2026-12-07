import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { AppError } from './errors';
import { messagesFor } from './i18n/messages';
import {
  DEFAULT_MAX_BODY_BYTES,
  parseJsonBody,
  parseSearchParams,
  parseWith,
  searchParamsObject,
  toFieldErrors,
} from './validation';

const schema = z.strictObject({
  title: z.string().min(1).max(5),
  count: z.number().int(),
  kind: z.enum(['a', 'b']).optional(),
  email: z.email().optional(),
});

function catchAppError(fn: () => unknown): AppError {
  try {
    fn();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error('expected an AppError');
}

async function catchAppErrorAsync(promise: Promise<unknown>): Promise<AppError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error('expected an AppError');
}

describe('parseWith', () => {
  it('returns parsed data when valid', () => {
    expect(parseWith(schema, { title: 'abc', count: 2 }, 'en')).toEqual({ title: 'abc', count: 2 });
  });

  it('throws VALIDATION_FAILED with one localised error per field', () => {
    const error = catchAppError(() =>
      parseWith(schema, { title: '', count: 'x', kind: 'c', email: 'no', extra: 1 }, 'en'),
    );
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.status).toBe(400);
    const t = messagesFor('en').validation;
    expect(error.fieldErrors).toEqual(
      expect.arrayContaining([
        { field: 'title', message: t.tooSmall },
        { field: 'count', message: t.invalidType },
        { field: 'kind', message: t.invalidValue },
        { field: 'email', message: t.invalidFormat },
        { field: 'extra', message: t.unrecognizedKeys },
      ]),
    );
  });

  it('reports missing fields as required, too-long values as too big, in Arabic when asked', () => {
    const error = catchAppError(() => parseWith(schema, { title: 'toolong' }, 'ar'));
    const t = messagesFor('ar').validation;
    expect(error.fieldErrors).toEqual(
      expect.arrayContaining([
        { field: 'title', message: t.tooBig },
        { field: 'count', message: t.required },
      ]),
    );
  });

  it('never echoes the submitted value', () => {
    const error = catchAppError(() => parseWith(schema, { title: 'secret-value-123', count: 1 }, 'en'));
    expect(JSON.stringify(error.fieldErrors)).not.toContain('secret-value-123');
  });

  it('labels root-level and custom issues', () => {
    const root = catchAppError(() => parseWith(z.string(), 5, 'en'));
    expect(root.fieldErrors).toEqual([
      { field: '(root)', message: messagesFor('en').validation.invalidType },
    ]);
    const custom = z.string().refine(() => false);
    const result = custom.safeParse('x');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(toFieldErrors(result.error, 'en')).toEqual([
        { field: '(root)', message: messagesFor('en').validation.invalid },
      ]);
    }
  });
});

describe('parseJsonBody', () => {
  const request = (body: string, headers: Record<string, string> = {}) =>
    new Request('https://app.test/api/v1/x', {
      method: 'POST',
      body,
      headers: { 'content-type': 'application/json', ...headers },
    });

  it('parses a valid JSON body', async () => {
    await expect(
      parseJsonBody(request('{"title":"a","count":1}'), schema, { locale: 'en' }),
    ).resolves.toEqual({
      title: 'a',
      count: 1,
    });
  });

  it('rejects malformed JSON as VALIDATION_FAILED', async () => {
    const error = await catchAppErrorAsync(parseJsonBody(request('{not json'), schema, { locale: 'en' }));
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.fieldErrors).toEqual([
      { field: '(body)', message: messagesFor('en').validation.invalidJson },
    ]);
  });

  it('rejects bodies over the limit as PAYLOAD_TOO_LARGE, by header or by actual size', async () => {
    const declared = await catchAppErrorAsync(
      parseJsonBody(request('{}', { 'content-length': String(DEFAULT_MAX_BODY_BYTES + 1) }), schema, {
        locale: 'en',
      }),
    );
    expect(declared.code).toBe('PAYLOAD_TOO_LARGE');
    const actual = await catchAppErrorAsync(
      parseJsonBody(request(JSON.stringify({ title: 'ي'.repeat(20) })), schema, {
        locale: 'en',
        maxBytes: 30,
      }),
    );
    expect(actual.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('validates the parsed body against the schema', async () => {
    const error = await catchAppErrorAsync(parseJsonBody(request('{"title":"a"}'), schema, { locale: 'en' }));
    expect(error.code).toBe('VALIDATION_FAILED');
  });
});

describe('parseSearchParams', () => {
  it('validates and coerces query parameters', () => {
    const query = z.object({
      limit: z.coerce.number().int().max(100).default(20),
      cursor: z.string().optional(),
    });
    expect(parseSearchParams(new URL('https://a.test/x?limit=50&cursor=c1'), query, 'en')).toEqual({
      limit: 50,
      cursor: 'c1',
    });
    expect(parseSearchParams(new URL('https://a.test/x'), query, 'en')).toEqual({ limit: 20 });
    expect(() => parseSearchParams(new URL('https://a.test/x?limit=500'), query, 'en')).toThrow(AppError);
  });
});

describe('US-071 repeated query parameters (API-105 `event`, style form, explode)', () => {
  it('US-071 TC-273 names listed as arrays keep every value; others keep the last', () => {
    const url = new URL('https://msq.test/api/v1/activity-log?event=sign_in&event=lockout&limit=5&limit=7');
    expect(searchParamsObject(url, ['event'])).toEqual({ event: ['sign_in', 'lockout'], limit: '7' });
    expect(searchParamsObject(new URL('https://msq.test/x?limit=1'), ['event'])).toEqual({ limit: '1' });
    expect(searchParamsObject(new URL('https://msq.test/x?event=a'), ['event'])).toEqual({ event: ['a'] });
  });
});
