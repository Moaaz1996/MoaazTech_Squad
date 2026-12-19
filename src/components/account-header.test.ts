import { afterEach, describe, expect, it, vi } from 'vitest';

import { accountHeader, ACCOUNT_META_NAME } from './account-header';
import { api } from './api-client';

const ACCOUNT = '0b8c6a1e-3f9d-4c2b-9e51-7d4a2f6c8b10';

/** A minimal document with or without the signed-in layout's meta tag. */
function fakeDocument(content?: string): Pick<Document, 'querySelector'> {
  return {
    querySelector: ((selector: string) =>
      content !== undefined && selector === `meta[name="${ACCOUNT_META_NAME}"]`
        ? ({ getAttribute: (name: string) => (name === 'content' ? content : null) } as unknown as Element)
        : null) as Document['querySelector'],
  };
}

describe('CR-020 C1 EC-184 X-Account-Id from the signed-in page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('US-119 EC-184 sends the account the page was rendered for', () => {
    expect(accountHeader(fakeDocument(ACCOUNT))).toEqual({ 'X-Account-Id': ACCOUNT });
  });

  it('US-119 sends no header on pages without a session (sign-in, password reset) or on the server', () => {
    expect(accountHeader(fakeDocument())).toEqual({});
    expect(accountHeader(fakeDocument('  '))).toEqual({});
    expect(accountHeader(undefined)).toEqual({});
  });

  it('US-119 EC-184 the api helper adds the header to every /api/v1 call', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('document', fakeDocument(ACCOUNT));
    await api('en', '/notes', { method: 'POST', body: { body: 'x' } });
    const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.headers).toMatchObject({ 'X-Account-Id': ACCOUNT, 'X-Requested-With': 'msq' });
  });
});
