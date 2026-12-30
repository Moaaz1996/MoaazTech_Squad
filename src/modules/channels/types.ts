import type { SendResult } from '@/modules/notifications';

/** The messaging channels of ADR-015 (CR-036: Microsoft Teams is the second one). */
export type ChatChannel = 'telegram' | 'teams';

/**
 * One message or button press of a person, whichever channel it came from (the webhook made it from the channel's own form).
 */
export interface ChannelUpdate {
  /** Unique in the channel: the same one twice is ignored. */
  eventId: string;
  sender: { userId: string; chatId: string; lang: 'ar' | 'en'; displayName: string | null };
  /** Null for a button press and for a message without text. */
  text: string | null;
  /** The pressed button: the id to answer (Telegram) and its data. */
  button: { callbackId: string | null; data: string | null } | null;
  /** The message with the pressed button, as `clearButtons` takes it. */
  messageRef: string | null;
  /** When the person sent it; only where the channel can deliver late (EC-355). */
  sentAt?: Date;
  /** CR-036: no message to work on, only a fixed answer (the app was installed, or it was called in a group). */
  notice?: 'welcome' | 'privateOnly';
}

/**
 * Port to a messaging channel, first the Telegram Bot API (implemented in src/channels/telegram, ADR-015). The module composes texts in the
 * app's Markdown subset; the transport renders them (Telegram: HTML, 4,096-character parts, right-to-left safe), applies
 * the rate limits (≤ 1 message/s per chat, ≤ 25/s overall) and honours `retry_after` on 429.
 */
export interface TelegramButton {
  text: string;
  /** callback_data, at most 64 bytes. */
  data: string;
}

export interface TelegramOutgoing {
  chatId: string;
  /** Markdown subset (see src/channels/telegram/render.ts). */
  text: string;
  language: 'ar' | 'en';
  /** Inline keyboard rows, attached to the last part. */
  buttons?: TelegramButton[][];
  /** An answer or report of an agent: Teams marks it as made by AI (RULE-173). */
  ai?: boolean;
}

export interface TelegramTransport {
  send(message: TelegramOutgoing): Promise<SendResult>;
  /** Stops the button's loading state; `text` shows as a short toast. Failures are ignored. */
  answerCallback(callbackId: string, text?: string): Promise<void>;
  /** Removes the buttons of a message once its choice was made. Failures are ignored. */
  clearButtons(chatId: string, messageId: string): Promise<void>;
  /**
   * CR-009 (RULE-078): replaces the text and buttons of a message the bot sent (editMessageText); `buttons`
   * empty removes them. Only the first 4,096-character part is kept.
   */
  edit(message: TelegramOutgoing & { messageId: string }): Promise<SendResult>;
}
