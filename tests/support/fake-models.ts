import { APICallError } from 'ai';
import { MockLanguageModelV3 } from 'ai/test';

import type { ModelFactory, ModelTarget } from '@/modules/ai';

/**
 * Fake AI models for unit and integration tests (no network): each call follows a script chosen by the test.
 * Scripts stream text in pieces, fail before any text (HTTP status), fail part-way, stall, or answer slowly.
 */
export interface Script {
  /** Text pieces streamed in order (default: one reply naming the model). */
  chunks?: string[];
  /** Fail before any text with this HTTP status (401, 402, 429, 500…). */
  status?: number;
  /** Response body for `status` (e.g. an insufficient_quota body). */
  responseBody?: string;
  retryAfterSeconds?: number;
  /** Fail after this many chunks (stream dropped part-way, EC-017). */
  failAfter?: number;
  /** Stop sending after this many chunks and never finish (timeout). */
  stallAfter?: number;
  /** Delay before each chunk. */
  delayMs?: number;
  usage?: { input: number; output: number };
}

export interface RecordedCall {
  target: ModelTarget;
  system: string;
  /** User/assistant messages as plain text. */
  messages: { role: string; text: string }[];
}

type Chooser = (target: ModelTarget, call: RecordedCall, index: number) => Script;

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

function promptText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((p: { type?: string; text?: string }) => (p.type === 'text' ? (p.text ?? '') : ''))
      .join('');
  }
  return '';
}

export class FakeModels {
  readonly calls: RecordedCall[] = [];
  private chooser: Chooser = (target) => ({ chunks: [`Reply from ${target.modelId}.`] });

  /** Script for every following call. */
  use(chooser: Chooser | Script): void {
    this.chooser = typeof chooser === 'function' ? chooser : () => chooser;
  }

  /** Scripts for the next calls in order; the last one repeats. */
  sequence(scripts: Script[]): void {
    let i = 0;
    this.chooser = () => scripts[Math.min(i++, scripts.length - 1)]!;
  }

  reset(): void {
    this.calls.length = 0;
    this.chooser = (target) => ({ chunks: [`Reply from ${target.modelId}.`] });
  }

  readonly factory: ModelFactory = (target) =>
    new MockLanguageModelV3({
      provider: target.provider,
      modelId: target.modelId,
      doStream: async (options) => {
        const call: RecordedCall = { target, system: '', messages: [] };
        for (const m of options.prompt) {
          if (m.role === 'system') call.system += m.content;
          else call.messages.push({ role: m.role, text: promptText(m.content) });
        }
        this.calls.push(call);
        const script = this.chooser(target, call, this.calls.length - 1);
        if (script.status) {
          throw new APICallError({
            message: `HTTP ${script.status}`,
            url: 'https://fake.invalid/v1/chat',
            requestBodyValues: {},
            statusCode: script.status,
            responseBody: script.responseBody ?? '{"error":{"message":"fake"}}',
            responseHeaders: script.retryAfterSeconds
              ? { 'retry-after': String(script.retryAfterSeconds) }
              : undefined,
            isRetryable: script.status === 429 || script.status >= 500,
          });
        }
        const chunks = script.chunks ?? [`Reply from ${target.modelId}.`];
        const signal = options.abortSignal;
        const stream = new ReadableStream({
          async start(controller) {
            try {
              controller.enqueue({ type: 'stream-start', warnings: [] });
              controller.enqueue({ type: 'text-start', id: 't' });
              for (const [i, delta] of chunks.entries()) {
                if (script.failAfter !== undefined && i >= script.failAfter) {
                  controller.enqueue({ type: 'error', error: new Error('connection dropped') });
                  controller.close();
                  return;
                }
                if (script.stallAfter !== undefined && i >= script.stallAfter) {
                  await sleep(3_600_000, signal);
                }
                if (script.delayMs) await sleep(script.delayMs, signal);
                controller.enqueue({ type: 'text-delta', id: 't', delta });
              }
              controller.enqueue({ type: 'text-end', id: 't' });
              const usage = script.usage ?? { input: 100, output: 20 };
              controller.enqueue({
                type: 'finish',
                finishReason: { unified: 'stop', raw: undefined },
                usage: {
                  inputTokens: {
                    total: usage.input,
                    noCache: usage.input,
                    cacheRead: undefined,
                    cacheWrite: undefined,
                  },
                  outputTokens: { total: usage.output, text: usage.output, reasoning: undefined },
                },
              });
              controller.close();
            } catch (error) {
              controller.error(error);
            }
          },
        });
        return { stream };
      },
    });
}
