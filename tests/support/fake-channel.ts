import type {
  ChannelAdapter,
  ExternalChannel,
  RenderedNotification,
  SendResult,
} from '@/modules/notifications';

/**
 * Fake channel adapter (no network): records what would be sent and answers with scripted results (`ok` by
 * default). `fail(n, result)` makes the next n sends return `result`. The Telegram fake stands in for the
 * slice 8 adapter to prove the channel abstraction (ADR-015) and the RULE-044 fallback.
 */
export class FakeChannel implements ChannelAdapter {
  readonly capabilities = { maxTextLength: 100_000, supportsButtons: false };

  constructor(readonly channel: ExternalChannel) {}

  readonly sent: { message: RenderedNotification; to: string | null; providerMessageId: string }[] = [];
  readonly attempts: RenderedNotification[] = [];
  private script: SendResult[] = [];
  private counter = 0;

  fail(times: number, result: SendResult = { status: 'retryable', code: 'DELIVERY_FAILED' }): void {
    for (let i = 0; i < times; i++) this.script.push(result);
  }

  reset(): void {
    this.sent.length = 0;
    this.attempts.length = 0;
    this.script = [];
  }

  async send(message: RenderedNotification, to: { email: string | null }): Promise<SendResult> {
    this.attempts.push(message);
    const scripted = this.script.shift();
    if (scripted) return scripted;
    const providerMessageId = `${this.channel}_${++this.counter}`;
    this.sent.push({ message, to: to.email, providerMessageId });
    return { status: 'ok', providerMessageId };
  }
}
