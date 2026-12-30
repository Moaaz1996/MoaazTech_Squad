import { z } from 'zod';

import { sha256Hex } from '@/lib/crypto/hash';
import type { ChannelUpdate } from '@/modules/channels';

import { fromTeamsText } from './render';

/** API-269 body: the parts of a Teams activity that the app reads. Unknown members are kept and ignored. */
export const teamsActivitySchema = z.looseObject({
  type: z.string().max(64),
  id: z.string().min(1).max(200),
  timestamp: z.string().max(40).optional(),
  serviceUrl: z.string().max(500),
  channelId: z.literal('msteams'),
  action: z.string().max(32).optional(),
  from: z.looseObject({ id: z.string().min(1).max(300), name: z.string().max(300).optional() }).optional(),
  recipient: z.looseObject({ id: z.string().max(300) }).optional(),
  conversation: z.looseObject({
    id: z.string().min(1).max(500),
    conversationType: z.string().max(32).optional(),
    tenantId: z.string().max(64).optional(),
  }),
  channelData: z.looseObject({ tenant: z.looseObject({ id: z.string().max(64) }).optional() }).optional(),
  locale: z.string().max(16).optional(),
  text: z.string().max(40_000).optional(),
  value: z.unknown().optional(),
  replyToId: z.string().max(200).optional(),
});
export type TeamsActivity = z.infer<typeof teamsActivitySchema>;

/** Where answers go; kept encrypted as the chat id of the link. */
const addressSchema = z.object({ s: z.string(), c: z.string() });

export function chatAddress(serviceUrl: string, conversationId: string): string {
  return JSON.stringify({ s: serviceUrl, c: conversationId });
}

export function readAddress(chatId: string): { serviceUrl: string; conversationId: string } {
  const { s, c } = addressSchema.parse(JSON.parse(chatId));
  return { serviceUrl: s, conversationId: c };
}

const buttonSchema = z.looseObject({ msq: z.string().max(64) });
/** ADR-050: messages are a little shorter than what is stored for one (10,000 characters). */
const MAX_TEXT = 10_000;

/**
 * The activity as one message or button press; null for everything that is not for the app (reactions, edits, typing). The
 * person is the pair of company and account (EC-353), kept as a hash with the server's salt.
 */
export function teamsChannelUpdate(activity: TeamsActivity, salt: string): ChannelUpdate | null {
  const { from, conversation } = activity;
  const tenant = conversation.tenantId ?? activity.channelData?.tenant?.id;
  if (!from || !tenant || from.id === activity.recipient?.id) return null;
  const update = {
    eventId: sha256Hex(`${conversation.id}|${activity.id}`),
    sender: {
      userId: `teams:${sha256Hex(`${salt}|teams-person|${tenant}|${from.id}`)}`,
      chatId: chatAddress(activity.serviceUrl, conversation.id),
      lang: activity.locale?.toLowerCase().startsWith('ar') ? ('ar' as const) : ('en' as const),
      displayName: from.name?.trim().slice(0, 100) || null,
    },
    text: null,
    button: null,
    messageRef: null,
  };
  const personal =
    conversation.conversationType === undefined || conversation.conversationType === 'personal';
  if (activity.type === 'installationUpdate')
    return activity.action === 'add' ? { ...update, notice: personal ? 'welcome' : 'privateOnly' } : null;
  if (activity.type !== 'message') return null;
  if (!personal) return { ...update, notice: 'privateOnly' };
  const sent = activity.timestamp ? new Date(activity.timestamp) : null;
  const sentAt = sent && !Number.isNaN(sent.getTime()) ? sent : undefined;
  const pressed = buttonSchema.safeParse(activity.value);
  if (pressed.success)
    return {
      ...update,
      button: { callbackId: null, data: pressed.data.msq },
      messageRef: activity.replyToId ?? null,
    };
  const text = fromTeamsText(activity.text ?? '');
  // Over the limit the text stays too long, so that the chat answers with its own message about it.
  return { ...update, sentAt, text: text ? text.slice(0, MAX_TEXT) : null };
}
