import type { SendResult } from '@/modules/notifications';

/**
 * Port to the Telegram Bot API (implemented in src/channels/telegram, ADR-015). The module composes texts in the
 * app's Markdown subset; the transport renders them (HTML, 4,096-character parts, right-to-left safe), applies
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
}

export interface TelegramTransport {
  send(message: TelegramOutgoing): Promise<SendResult>;
  /** Stops the button's loading state; `text` shows as a short toast. Failures are ignored. */
  answerCallback(callbackId: string, text?: string): Promise<void>;
  /** Removes the buttons of a message once its choice was made. Failures are ignored. */
  clearButtons(chatId: string, messageId: number): Promise<void>;
  /**
   * CR-009 (RULE-078): replaces the text and buttons of a message the bot sent (editMessageText); `buttons`
   * empty removes them. Only the first 4,096-character part is kept.
   */
  edit(message: TelegramOutgoing & { messageId: number }): Promise<SendResult>;
}
