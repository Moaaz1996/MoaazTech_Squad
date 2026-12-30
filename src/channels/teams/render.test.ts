import { describe, expect, it } from 'vitest';

import { teamsActivitySchema, teamsChannelUpdate } from './activity';
import { teamsManifest } from './package';
import { fromTeamsText, toTeamsText } from './render';

const APP = '11111111-2222-4333-8444-555555555555';
const activity = (values: Record<string, unknown> = {}) =>
  teamsActivitySchema.parse({
    type: 'message',
    id: 'm1',
    timestamp: '2026-12-01T09:00:00Z',
    serviceUrl: 'https://smba.trafficmanager.net/emea/',
    channelId: 'msteams',
    from: { id: '29:a', name: 'Sara' },
    recipient: { id: `28:${APP}` },
    conversation: { id: 'a:1', conversationType: 'personal', tenantId: 'company-1' },
    locale: 'ar-SA',
    text: 'hello&nbsp;<at>Squad</at>',
    ...values,
  });

describe('Microsoft Teams texts and activities (CR-036, ADR-050)', () => {
  it('US-172 TC-574 headings, lists and line breaks become what Teams can show; no text can become a tag', () => {
    expect(toTeamsText('## Plan\n- one\n- `two`\n\n**Bold** <b>x</b> & [a](https://x.test)', 'en')).toBe(
      '**Plan**<br>• one<br>• two<br><br>**Bold** &lt;b&gt;x&lt;/b&gt; &amp; [a](https://x.test)',
    );
    expect(toTeamsText('الخطة\nSAMA تعميم', 'ar')).toBe('الخطة<br>\u200FSAMA تعميم');
    expect(fromTeamsText('<at>Squad</at>&nbsp;hello')).toBe('hello');
  });

  it('EC-353 a person is a company and an account together, never kept in the clear', () => {
    const id = (values = {}) => teamsChannelUpdate(activity(values), 'salt')!.sender.userId;
    expect(id()).toMatch(/^teams:[0-9a-f]{64}$/);
    expect(id()).toBe(id({ id: 'm2' }));
    expect(id({ conversation: { id: 'a:1', conversationType: 'personal', tenantId: 'company-2' } })).not.toBe(
      id(),
    );
    expect(teamsChannelUpdate(activity(), 'other')!.sender.userId).not.toBe(id());
  });

  it('EC-354 only a message in the private chat is read; a group gets the fixed sentence', () => {
    expect(teamsChannelUpdate(activity(), 's')).toMatchObject({ text: 'hello', sender: { lang: 'ar' } });
    expect(teamsChannelUpdate(activity({ type: 'typing' }), 's')).toBeNull();
    expect(teamsChannelUpdate(activity({ type: 'messageReaction' }), 's')).toBeNull();
    expect(teamsChannelUpdate(activity({ from: { id: `28:${APP}` } }), 's')).toBeNull(); // our own message
    expect(teamsChannelUpdate(activity({ from: undefined }), 's')).toBeNull();
    const group = { id: '19:g', conversationType: 'groupChat', tenantId: 'company-1' };
    const inGroup = teamsChannelUpdate(activity({ conversation: group }), 's')!;
    expect(inGroup).toMatchObject({ notice: 'privateOnly', text: null });
    const added = { type: 'installationUpdate', action: 'add' };
    expect(teamsChannelUpdate(activity(added), 's')).toMatchObject({ notice: 'welcome' });
    expect(teamsChannelUpdate(activity({ ...added, action: 'remove' }), 's')).toBeNull();
    expect(teamsChannelUpdate(activity({ value: { msq: 'rm:1:done' }, replyToId: 'm9' }), 's')).toMatchObject(
      {
        button: { data: 'rm:1:done' },
        messageRef: 'm9',
        text: null,
      },
    );
  });

  it('US-171 the app package keeps to the limits of Microsoft and holds only public facts', () => {
    const m = teamsManifest(APP, 'https://squad.example.test');
    expect(m.id).toBe(APP);
    expect(m.name.short.length).toBeLessThanOrEqual(30);
    expect(m.description.short.length).toBeLessThanOrEqual(80);
    expect(m.bots[0]).toMatchObject({ botId: APP, scopes: ['personal'] });
    expect(m.developer.privacyUrl).toBe('https://squad.example.test/en/privacy');
  });
});
