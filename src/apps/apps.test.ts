import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { AppProviderError, AppQuestionError } from '@/modules/apps';

import { GOOGLE_OPERATIONS, GoogleApps, MicrosoftApps } from '.';

const config = (fetcher: typeof fetch) => ({ clientId: 'id', clientSecret: 'secret', fetch: fetcher });
const FILE_ADDRESS = 'https://files.test/a';
const answer =
  (body: unknown, status = 200) =>
  async () =>
    new Response(JSON.stringify(body), { status });

describe('CR-035 adapters of Microsoft and Google', () => {
  it('TC-570 SEC-102 only seven operations of Google can be called, and none shares or answers an invitation', () => {
    expect(GOOGLE_OPERATIONS).toEqual([
      'list_events',
      'get_event',
      'create_event',
      'update_event',
      'delete_event',
      'get_file_metadata',
      'download_file_content',
    ]);
    const source = readFileSync(path.join(import.meta.dirname, 'google.ts'), 'utf8');
    expect(source.match(/\.call\(\s*token,\s*'[a-z_]+'/gu)?.map((m) => m.split("'")[1])).toEqual([
      ...GOOGLE_OPERATIONS,
    ]);
  });

  it('asks for the smallest rights that exist, with PKCE', () => {
    const args = {
      parts: ['calendar' as const],
      state: 's',
      challenge: 'c',
      redirectUri: 'https://app.test/back',
    };
    const ms = new URL(new MicrosoftApps(config(fetch)).authUrl(args));
    const google = new URL(new GoogleApps(config(fetch)).authUrl(args));
    expect(ms.origin + ms.pathname).toBe('https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
    expect(ms.searchParams.get('scope')).toBe('openid email profile offline_access Calendars.ReadWrite');
    expect(google.searchParams.get('scope')).toBe(
      'openid email https://www.googleapis.com/auth/calendar.events',
    );
    for (const url of [ms, google]) {
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.toString()).not.toContain('secret');
    }
  });

  it('EC-351 an answer in an unknown form is "not available", never an empty calendar', async () => {
    const day = [new Date('2026-11-22'), new Date('2026-11-23')] as const;
    for (const body of [{}, { items: [] }, []])
      await expect(new MicrosoftApps(config(answer(body))).listEvents('t', ...day)).rejects.toBeInstanceOf(
        AppProviderError,
      );
    const google = (result: unknown) => new GoogleApps(config(answer({ result }))).listEvents('t', ...day);
    await expect(google(undefined)).rejects.toBeInstanceOf(AppProviderError);
    await expect(google({ content: [{ type: 'text', text: 'Hello' }] })).rejects.toBeInstanceOf(
      AppProviderError,
    );
    expect(await google({ structuredContent: { events: [] } })).toEqual({ events: [], more: false });
  });

  it('DEF-049 says when the calendar has more events than were read', async () => {
    const days = [new Date('2026-11-22'), new Date('2026-12-22')] as const;
    const ms = (body: unknown) => new MicrosoftApps(config(answer(body))).listEvents('t', ...days);
    expect((await ms({ value: [] })).more).toBe(false);
    expect((await ms({ value: [], '@odata.nextLink': 'https://graph.test/next' })).more).toBe(true);
    expect((await ms({ value: Array(200).fill({}) })).more).toBe(true);
    const google = (events: unknown[], nextPageToken?: string) =>
      new GoogleApps(config(answer({ result: { structuredContent: { events, nextPageToken } } }))).listEvents(
        't',
        ...days,
      );
    expect((await google([], 'next')).more).toBe(true);
    expect((await google(Array(200).fill({}))).more).toBe(true);
  });

  it('TC-570 RULE-152 mail of Microsoft is only searched, read and sent: no other call exists', () => {
    const source = readFileSync(path.join(import.meta.dirname, 'microsoft.ts'), 'utf8');
    const [, mail = ''] = /readonly mail: MailApi = \{(.*?)\n {2}\};/su.exec(source) ?? [];
    expect(mail.match(/this\.\w+\(/gu)).toEqual(Array(4).fill('this.mailCall('));
    expect(source).toMatch(/private mailCall\(.{0,200}method: 'POST'/su);
    expect(mail).not.toMatch(/PATCH|DELETE|\/move|\/copy|createReply|messageRules/u);
    const ms = new MicrosoftApps(config(fetch));
    const args = {
      parts: ['mail' as const],
      state: 's',
      challenge: 'c',
      redirectUri: 'https://app.test/back',
    };
    expect(new URL(ms.authUrl(args)).searchParams.get('scope')).toBe(
      'openid email profile offline_access Mail.Read Mail.Send',
    );
  });

  it('SEC-102 our key never goes to the address where Microsoft keeps the file', async () => {
    const seen: { url: string; key: boolean }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      seen.push({ url, key: 'authorization' in (init.headers ?? {}) });
      if (url.endsWith('/content'))
        return new Response(null, { status: 302, headers: { location: FILE_ADDRESS } });
      if (url === FILE_ADDRESS) return new Response('12345');
      return new Response(JSON.stringify({ id: 'a', name: 'a.txt', size: 5, file: {} }));
    }) as typeof fetch;
    const apps = new MicrosoftApps(config(fetcher));
    expect(Buffer.from((await apps.downloadFile('t', 'a', 10)).bytes).toString()).toBe('12345');
    expect(seen.map((s) => s.key)).toEqual([true, true, false]);
    // The header or the list may be wrong about the size: reading stops at the limit.
    await expect(apps.downloadFile('t', 'a', 5)).resolves.toBeDefined();
    const small = new MicrosoftApps(
      config((async (url: string, init: RequestInit) =>
        url === FILE_ADDRESS ? new Response('123456') : fetcher(url, init)) as typeof fetch),
    );
    await expect(small.downloadFile('t', 'a', 5)).rejects.toMatchObject({ failure: 'too_large' });
  });

  it('RULE-150 the window of Google asks for the right to the chosen files alone', () => {
    const url = new URL(
      new GoogleApps(config(fetch)).windowUrl({
        state: 's',
        redirectUri: 'https://app.test/b',
        address: 'a@b.test',
      }),
    );
    expect(url.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file');
    expect(url.searchParams.get('trigger_onepick')).toBe('true');
  });

  it('EC-298 a change without an answer is not certain; a reading is', async () => {
    const lost = config(async () => {
      throw new TypeError('fetch failed');
    });
    const event = { id: 'e', guests: [] } as never;
    for (const provider of [new MicrosoftApps(lost), new GoogleApps(lost)]) {
      await expect(provider.cancelEvent('t', event, { locale: 'en' })).rejects.toMatchObject({
        certain: false,
      });
      await expect(provider.getEvent('t', 'e')).rejects.toMatchObject({ certain: true });
    }
  });

  it('DEF-055 a change at Google can be asked for: headers, the question from a stream, and the second call', async () => {
    const sent: { headers: Record<string, string>; body: { id: number; params: Record<string, unknown> } }[] =
      [];
    const question = (properties: unknown) => ({
      resultType: 'input_required',
      requestState: 'mark',
      inputRequests: {
        q: {
          method: 'elicitation/create',
          params: { mode: 'form', message: 'M', requestedSchema: { properties } },
        },
      },
    });
    let result: unknown = question({
      f: { title: 'T', enum: ['ALLOW_ONCE', 'DENY_ONCE'], enumNames: ['Yes'] },
    });
    const google = new GoogleApps(
      config((async (_url: string, init: RequestInit) => {
        sent.push({ headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
        return new Response(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: 1, result })}\n\n`);
      }) as typeof fetch),
    );
    const event = { id: 'e', guests: [] } as never;
    const asked = await google.cancelEvent('t', event, { locale: 'ar' }).catch((e: unknown) => e);
    expect(asked).toBeInstanceOf(AppQuestionError);
    const { question: got } = asked as AppQuestionError;
    expect(got).toEqual({
      title: 'T',
      message: 'M',
      options: [
        { id: 'ALLOW_ONCE', label: 'Yes' },
        { id: 'DENY_ONCE', label: 'DENY_ONCE' },
      ],
      key: 'q',
      field: 'f',
      state: 'mark',
      answers: {},
    });
    expect(sent[0]?.headers).toMatchObject({
      'mcp-protocol-version': '2026-07-28',
      'mcp-method': 'tools/call',
      'mcp-name': 'delete_event',
      'accept-language': 'ar',
    });
    expect(sent[0]?.body.params).not.toHaveProperty('inputResponses');
    result = { resultType: 'complete', content: [{ type: 'text', text: '{}' }] };
    await google.cancelEvent('t', event, { locale: 'ar', answered: { question: got, option: 'ALLOW_ONCE' } });
    expect(sent[1]?.body).toMatchObject({
      id: 2,
      params: {
        name: 'delete_event',
        arguments: (sent[0]?.body.params as { arguments: unknown }).arguments,
        requestState: 'mark',
        inputResponses: { q: { action: 'accept', content: { f: 'ALLOW_ONCE' } } },
      },
    });
    // A form that we cannot show is never answered.
    result = question({ a: { enum: ['X'] }, b: { enum: ['Y'] } });
    await expect(google.cancelEvent('t', event, { locale: 'en' })).rejects.toMatchObject({
      failure: 'refused',
      reason: 'CONSENT',
    });
  });
});
