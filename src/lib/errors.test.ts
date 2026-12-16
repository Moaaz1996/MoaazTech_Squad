import { describe, expect, it } from 'vitest';

import {
  AppError,
  ERROR_CODES,
  ERROR_DEFINITIONS,
  isAppError,
  isErrorCode,
  PROBLEM_CONTENT_TYPE,
  problemResponse,
  problemTypeFor,
  toProblem,
} from './errors';
import { messagesFor } from './i18n/messages';

describe('AppError', () => {
  it('takes status and default rule from the code catalogue', () => {
    const error = new AppError('MESSAGE_TOO_LONG');
    expect(error.status).toBe(422);
    expect(error.rule).toBe('RULE-009');
    expect(error.message).toBe('MESSAGE_TOO_LONG');
    expect(isAppError(error)).toBe(true);
    expect(isAppError(new Error('x'))).toBe(false);
  });

  it('allows the rule to be overridden and keeps the cause', () => {
    const cause = new Error('db');
    const error = new AppError('CONFLICT', { rule: 'RULE-025', cause });
    expect(error.rule).toBe('RULE-025');
    expect(error.cause).toBe(cause);
  });

  it('uses only HTTP error statuses', () => {
    for (const code of ERROR_CODES) {
      const { status } = ERROR_DEFINITIONS[code];
      expect(status, code).toBeGreaterThanOrEqual(400);
      expect(status, code).toBeLessThan(600);
    }
    expect(isErrorCode('NOT_FOUND')).toBe(true);
    expect(isErrorCode('toString')).toBe(false);
  });
});

describe('toProblem (RFC 9457)', () => {
  it('maps an AppError to a localised problem with code, rule and request id', () => {
    const problem = toProblem(new AppError('MESSAGE_TOO_LONG'), {
      locale: 'en',
      requestId: 'req-1',
      instance: '/x',
    });
    expect(problem).toEqual({
      type: 'https://msq.example/problems/message-too-long',
      title: messagesFor('en').errors.MESSAGE_TOO_LONG,
      status: 422,
      code: 'MESSAGE_TOO_LONG',
      rule: 'RULE-009',
      requestId: 'req-1',
      instance: '/x',
    });
  });

  it('SEC-045 RULE-093 the database refusal while a category is being deleted is 409 CONFLICT, other database errors stay 500', () => {
    const refusal = Object.assign(new Error('ACCOUNT_DELETING'), { code: 'P0001' });
    expect(toProblem(refusal, { locale: 'en' })).toMatchObject({
      status: 409,
      code: 'CONFLICT',
      rule: 'RULE-093',
    });
    expect(
      toProblem(Object.assign(new Error('KB_WRITE_REQUIRES_OWNER_ACTION'), { code: 'P0001' }), {
        locale: 'en',
      }),
    ).toMatchObject({ status: 500, code: 'INTERNAL_ERROR' });
    expect(
      toProblem(Object.assign(new Error('ACCOUNT_DELETING'), { code: '23505' }), { locale: 'en' }).status,
    ).toBe(500);
  });

  it('uses the Arabic title for Arabic requests; the code never changes', () => {
    const problem = toProblem(new AppError('NOT_FOUND'), { locale: 'ar' });
    expect(problem.title).toBe(messagesFor('ar').errors.NOT_FOUND);
    expect(problem.code).toBe('NOT_FOUND');
    expect(problem).not.toHaveProperty('rule');
  });

  it('includes field errors, detail, retry hint and documented extensions', () => {
    const problem = toProblem(
      new AppError('CONFIRMATION_REQUIRED', {
        detail: 'Five agents selected.',
        fieldErrors: [{ field: 'content', message: 'm' }],
        retryAfterSeconds: 3,
        extensions: { confirmToken: 'tok' },
      }),
      { locale: 'en' },
    );
    expect(problem.detail).toBe('Five agents selected.');
    expect(problem.errors).toEqual([{ field: 'content', message: 'm' }]);
    expect(problem.retryAfterSeconds).toBe(3);
    expect(problem.confirmToken).toBe('tok');
  });

  it('does not let extensions override the standard members', () => {
    const problem = toProblem(new AppError('CONFLICT', { extensions: { status: 200, code: 'X' } }), {
      locale: 'en',
    });
    expect(problem.status).toBe(409);
    expect(problem.code).toBe('CONFLICT');
  });

  it('omits an empty field error list', () => {
    const problem = toProblem(new AppError('VALIDATION_FAILED', { fieldErrors: [] }), { locale: 'en' });
    expect(problem).not.toHaveProperty('errors');
  });

  it('hides unknown errors behind INTERNAL_ERROR without leaking the message', () => {
    const problem = toProblem(new Error('password=hunter2 at /srv/app.ts:12'), {
      locale: 'en',
      requestId: 'r',
    });
    expect(problem.code).toBe('INTERNAL_ERROR');
    expect(problem.status).toBe(500);
    expect(JSON.stringify(problem)).not.toContain('hunter2');
    expect(JSON.stringify(problem)).not.toContain('app.ts');
    expect(toProblem('a string', { locale: 'en' }).code).toBe('INTERNAL_ERROR');
  });

  it('builds kebab-case type URIs', () => {
    expect(problemTypeFor('AI_OUT_OF_CREDIT')).toBe('https://msq.example/problems/ai-out-of-credit');
  });
});

describe('problemResponse', () => {
  it('returns problem+json, no-store and the status', async () => {
    const res = problemResponse(toProblem(new AppError('NOT_FOUND'), { locale: 'en' }), { 'X-Extra': '1' });
    expect(res.status).toBe(404);
    expect(res.headers.get('content-type')).toBe(PROBLEM_CONTENT_TYPE);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(res.headers.get('x-extra')).toBe('1');
    expect(res.headers.has('retry-after')).toBe(false);
    expect(await res.json()).toMatchObject({ code: 'NOT_FOUND', status: 404 });
  });

  it('sets Retry-After for rate limiting', () => {
    const res = problemResponse(
      toProblem(new AppError('RATE_LIMITED', { retryAfterSeconds: 30 }), { locale: 'en' }),
    );
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('30');
  });
});

describe('CR-008 localized problem detail', () => {
  it('writes the detail in the request language with the limit filled in; the shape stays a string', () => {
    const error = new AppError('FILE_TOO_LARGE', {
      detail: 'ignored when a localized detail is given',
      localizedDetail: { key: 'meetingFileTooLarge', params: { maxMb: 50 } },
      extensions: { maxBytes: 50 * 1024 * 1024 },
    });
    const en = toProblem(error, { locale: 'en' });
    expect(en.detail).toBe(
      'The audio file is too large. The limit is 50 MB per file. Record the meeting with the in-app recorder, or upload a shorter file.',
    );
    expect(en.maxBytes).toBe(50 * 1024 * 1024);
    const ar = toProblem(error, { locale: 'ar' });
    expect(ar.detail).toContain('50 ميغابايت');
    expect(
      toProblem(new AppError('FILE_TOO_LARGE', { localizedDetail: { key: 'fileTooLarge' } }), {
        locale: 'en',
      }).detail,
    ).toBe('The file is too large. The limit is {maxMb} MB per file.');
  });
});
