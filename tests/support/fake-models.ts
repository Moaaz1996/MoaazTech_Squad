import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';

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
  /** Send this provider error object inside the stream before any text (as OpenAI-compatible streams do). */
  streamError?: unknown;
  /** Fail after this many chunks (stream dropped part-way, EC-017). */
  failAfter?: number;
  /** Stop sending after this many chunks and never finish (timeout). */
  stallAfter?: number;
  /** Delay before each chunk. */
  delayMs?: number;
  usage?: { input: number; output: number };
  /** Cost the provider reports for the call, in USD (as OpenRouter's `usage.cost`; DEF-006). */
  costUsd?: number;
  /** Ask for these tool calls (no text) and end the step with finish reason tool-calls. */
  toolCalls?: { toolName: string; input: unknown }[];
  /** Searches the provider makes itself before the text; the sources are cited at the end of the text (RULE-131). */
  searches?: number;
  /** Those searches end with an error. */
  searchFails?: boolean;
  sources?: { url: string; title: string; citedText?: string }[];
}

export interface RecordedCall {
  target: ModelTarget;
  system: string;
  /** User/assistant/tool messages as plain text (tool results included). */
  messages: { role: string; text: string }[];
  /** Image parts sent with the prompt. */
  images: number;
  /** Names of the tools offered to the model. */
  tools: string[];
  /** The provider was offered its own web search (RULE-131). */
  providerSearch: boolean;
  /** Reply length asked for (after the gateway's per-provider cap). */
  maxOutputTokens: number | undefined;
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
      .map((p: { type?: string; text?: string; output?: { type?: string; value?: unknown } }) => {
        if (p.type === 'text') return p.text ?? '';
        if (p.type === 'tool-result') {
          const v = p.output?.value;
          return typeof v === 'string' ? v : JSON.stringify(v ?? null);
        }
        return '';
      })
      .join('');
  }
  return '';
}

function imageCount(content: unknown): number {
  return Array.isArray(content)
    ? content.filter(
        (p: { type?: string; mediaType?: string }) => p.type === 'file' && p.mediaType?.startsWith('image'),
      ).length
    : 0;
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
    new MockLanguageModelV4({
      provider: target.provider,
      modelId: target.modelId,
      doStream: async (options) => {
        const call: RecordedCall = {
          target,
          system: '',
          messages: [],
          images: 0,
          tools: (options.tools ?? []).map((t) => t.name),
          providerSearch: (options.tools ?? []).some((t) => t.type === 'provider'),
          maxOutputTokens: options.maxOutputTokens,
        };
        for (const m of options.prompt) {
          if (m.role === 'system') call.system += m.content;
          else {
            call.messages.push({ role: m.role, text: promptText(m.content) });
            call.images += imageCount(m.content);
          }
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
              if (script.toolCalls?.length) {
                for (const [i, c] of script.toolCalls.entries()) {
                  controller.enqueue({
                    type: 'tool-call',
                    toolCallId: `call-${i}-${Math.random().toString(36).slice(2, 8)}`,
                    toolName: c.toolName,
                    input: JSON.stringify(c.input),
                  });
                }
                const usage = script.usage ?? { input: 100, output: 10 };
                controller.enqueue({
                  type: 'finish',
                  finishReason: { unified: 'tool-calls', raw: undefined },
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
                return;
              }
              if (script.streamError !== undefined) {
                controller.enqueue({ type: 'error', error: script.streamError });
                controller.close();
                return;
              }
              for (let i = 0; i < (script.searches ?? 0); i++) {
                const search = { toolCallId: `search-${i}`, toolName: 'web_search' };
                controller.enqueue({
                  type: 'tool-call',
                  ...search,
                  input: '{"query":"q"}',
                  providerExecuted: true,
                });
                controller.enqueue({
                  type: 'tool-result',
                  ...search,
                  result: script.sources ?? [],
                  isError: script.searchFails,
                });
              }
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
              controller.enqueue({
                type: 'text-end',
                id: 't',
                ...(script.sources
                  ? {
                      citations: script.sources.map(({ url, title, citedText }) => ({
                        source: { type: 'source', sourceType: 'url', id: url, url, title },
                        citedText,
                      })),
                    }
                  : {}),
              });
              const usage = script.usage ?? { input: 100, output: 20 };
              controller.enqueue({
                type: 'finish',
                finishReason: { unified: 'stop', raw: undefined },
                ...(script.costUsd === undefined
                  ? {}
                  : { providerMetadata: { openrouter: { reportedCostUsd: script.costUsd } } }),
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
