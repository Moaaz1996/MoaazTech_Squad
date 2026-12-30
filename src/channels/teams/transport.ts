import { sha256Hex } from '@/lib/crypto/hash';
import type { Db } from '@/lib/db/types';
import { messagesFor } from '@/lib/i18n/messages';
import { consumeToken, type RateLimitRule } from '@/lib/rate-limit';
import type { Clock } from '@/lib/time/clock';
import type { TelegramButton, TelegramOutgoing, TelegramTransport } from '@/modules/channels';
import type { SendResult } from '@/modules/notifications';

import { readAddress } from './activity';
import type { ConnectorResult, TeamsConnector } from './connector';
import { toTeamsText } from './render';

/**
 * Microsoft Teams transport (ADR-050, RULE-044, RULE-173). A text and its buttons are two messages: Teams cannot take the
 * buttons off a message, so the one with the buttons is deleted once a choice was made. An id is therefore
 * "<text message>|<message with the buttons>". Answers of an agent carry Microsoft's mark "AI generated" and a link to report them.
 */
export interface TeamsTransportDeps {
  connector: TeamsConnector;
  db: Db;
  clock: Clock;
  sleep: (ms: number) => Promise<void>;
  appUrl?: string;
  /** Longest wait inside one send; the job tries again after longer ones. */
  maxWaitMs?: number;
}

const PER_CHAT: RateLimitRule = { limit: 1, windowSeconds: 1 };
/** Teams takes about 100 KB for one message; the text stays well below. */
const MAX_TEXT = 25_000;

const AI_MARK = {
  type: 'https://schema.org/Message',
  '@type': 'Message',
  '@context': 'https://schema.org',
  '@id': '',
  additionalType: ['AIGeneratedContent'],
};

function card(buttons: TelegramButton[][], language: 'ar' | 'en') {
  return {
    type: 'message',
    attachments: [
      {
        contentType: 'application/vnd.microsoft.card.adaptive',
        content: {
          $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
          type: 'AdaptiveCard',
          version: '1.5',
          rtl: language === 'ar',
          body: buttons.map((row) => ({
            type: 'ActionSet',
            actions: row.map((b) => ({ type: 'Action.Submit', title: b.text, data: { msq: b.data } })),
          })),
        },
      },
    ],
  };
}

export class TeamsTransport implements TelegramTransport {
  constructor(private readonly deps: TeamsTransportDeps) {}

  private text(message: TelegramOutgoing) {
    const { language } = message;
    let text = toTeamsText(Array.from(message.text).slice(0, MAX_TEXT).join(''), language);
    if (message.ai && this.deps.appUrl) {
      const link = `${this.deps.appUrl.replace(/\/+$/u, '')}/${language}/privacy`;
      text += `<br><br>[${messagesFor(language).teamsBot.report}](${link})`;
    }
    return {
      type: 'message',
      textFormat: 'markdown',
      text,
      ...(message.ai ? { entities: [AI_MARK] } : {}),
    };
  }

  /** One call, after waiting for its turn; a longer wait goes back to the job (RULE-044). */
  private async call(
    chatId: string,
    run: () => Promise<ConnectorResult>,
  ): Promise<SendResult & { id?: string | null }> {
    const { db, clock, sleep, maxWaitMs = 10_000 } = this.deps;
    let waited = 0;
    const wait = async (ms: number): Promise<boolean> => {
      if (waited + ms > maxWaitMs) return false;
      waited += ms;
      await sleep(ms);
      return true;
    };
    for (;;) {
      const turn = await consumeToken(db, `teams:chat:${sha256Hex(chatId)}`, PER_CHAT, clock);
      const turnMs = turn.retryAfterSeconds * 1000;
      if (!turn.allowed) {
        if (await wait(turnMs)) continue;
        return { status: 'retryable', code: 'RATE_LIMITED', retryAfterMs: turnMs };
      }
      const result = await run();
      if (result.ok) return { status: 'ok', id: result.id };
      if (result.kind === 'permanent') return { status: 'permanent', code: result.code };
      if (result.kind === 'retryable') return { status: 'retryable', code: 'DELIVERY_FAILED' };
      if (!(await wait(result.retryAfterMs)))
        return { status: 'retryable', code: 'RATE_LIMITED', retryAfterMs: result.retryAfterMs };
    }
  }

  private async sendCard(message: TelegramOutgoing): Promise<string> {
    if (!message.buttons?.length) return '';
    const body = card(message.buttons, message.language);
    const { connector } = this.deps;
    const sent = await this.call(message.chatId, () =>
      connector.call('POST', readAddress(message.chatId), null, body),
    );
    // The text is there already: buttons that fail are not a reason to send the text a second time.
    return sent.status === 'ok' ? (sent.id ?? '') : '';
  }

  async send(message: TelegramOutgoing): Promise<SendResult> {
    const { connector } = this.deps;
    const sent = await this.call(message.chatId, () =>
      connector.call('POST', readAddress(message.chatId), null, this.text(message)),
    );
    if (sent.status !== 'ok') return sent;
    return { status: 'ok', providerMessageId: `teams_${sent.id ?? ''}|${await this.sendCard(message)}` };
  }

  /** The new text in place, then the buttons that are left; the message with the buttons goes when none is left. */
  async edit(message: TelegramOutgoing & { messageId: string }): Promise<SendResult> {
    const { connector } = this.deps;
    const [textId = '', cardId = ''] = message.messageId.split('|');
    const address = readAddress(message.chatId);
    const changed = await this.call(message.chatId, () =>
      connector.call('PUT', address, textId, { ...this.text(message), id: textId }),
    );
    if (changed.status !== 'ok' || !cardId) return changed.status === 'ok' ? { status: 'ok' } : changed;
    const body = card(message.buttons ?? [], message.language);
    await this.call(message.chatId, () =>
      message.buttons?.length
        ? connector.call('PUT', address, cardId, { ...body, id: cardId })
        : connector.call('DELETE', address, cardId),
    );
    return { status: 'ok' };
  }

  /** Teams has no short note at a button; the service sends a message instead. */
  async answerCallback(): Promise<void> {}

  async clearButtons(chatId: string, messageId: string): Promise<void> {
    await this.call(chatId, () => this.deps.connector.call('DELETE', readAddress(chatId), messageId));
  }
}
