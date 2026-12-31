import { createHash } from 'node:crypto';

/**
 * Fake AI provider and OpenRouter endpoints for tests (no network). Behaviour is chosen by the API key:
 *   keys starting "sk-valid" → 200; "sk-revoked" → 401; "sk-nocredit" → 402 / 429 insufficient_quota;
 *   "sk-busy" → 429; "sk-down" → network error. OpenRouter: code "good-code" → key "sk-valid-openrouter".
 * Model lists (API-021) use each provider's response shape; {@link FAKE_MODEL_IDS} are the ids returned.
 * Streaming replies (ModelGateway, slice 3): Anthropic Messages and OpenAI-style Chat Completions as server-sent
 * events. The reply names the model and echoes the start of the question. Markers in the last user message:
 *   "[[slow]]" → 60 pieces, 120 ms apart (Stop tests); "[[cut]]" → two pieces, then the connection drops (first time per question only).
 * Realtime Broadcast (POST /realtime/v1/api/broadcast/…) is accepted and counted.
 * Speech (POST …/audio/transcriptions, multipart, slice 6): silent WAV audio → empty text; language "ar" →
 * Arabic text, "en" → English, none → a mixed Arabic/English sentence (EC-041). Keys as above ("sk-busy" → 429).
 * The `prompt` and `temperature` fields are recorded; "sk-valid-echo…" answers a silent clip with the prompt (EC-094).
 */
import { FakeBotService } from './fake-bot-service';
import { calendarResponse } from './fake-calendars';
import { FakeBotApi } from './fake-telegram';

export interface UpstreamCall {
  url: string;
  method: string;
}

function keyFrom(headers: Headers): string {
  return (
    headers.get('x-api-key') ??
    headers.get('x-goog-api-key') ??
    headers.get('authorization')?.replace(/^Bearer\s+/i, '') ??
    ''
  );
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Model ids every fake provider lists (Google ones without the "models/" prefix after parsing). */
export const FAKE_MODEL_IDS = ['fast-model-1', 'smart-model-2'] as const;

function modelList(url: string): unknown {
  if (url.includes('generativelanguage') || url.includes('/google/')) {
    return {
      models: [
        {
          name: 'models/fast-model-1',
          displayName: 'Fast Model 1',
          inputTokenLimit: 32000,
          supportedGenerationMethods: ['generateContent'],
        },
        {
          name: 'models/smart-model-2',
          displayName: 'Smart Model 2',
          inputTokenLimit: 128000,
          supportedGenerationMethods: ['generateContent'],
        },
        { name: 'models/embed-1', displayName: 'Embed 1', supportedGenerationMethods: ['embedContent'] },
      ],
    };
  }
  if (url.includes('openrouter')) {
    return {
      data: [
        { id: 'fast-model-1', name: 'Fast Model 1', context_length: 32000, supported_parameters: ['tools'] },
        { id: 'smart-model-2', name: 'Smart Model 2', context_length: 128000, supported_parameters: [] },
      ],
    };
  }
  return {
    data: [
      { id: 'fast-model-1', display_name: 'Fast Model 1', context_window: 32000 },
      { id: 'smart-model-2', display_name: 'Smart Model 2', context_window: 128000 },
    ],
  };
}

const encoder = new TextEncoder();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Text of the last user message of a Chat Completions or Anthropic Messages request body. */
function lastUserText(body: string | null): string {
  try {
    const parsed = JSON.parse(body ?? '{}') as { messages?: { role: string; content: unknown }[] };
    const last = [...(parsed.messages ?? [])].reverse().find((m) => m.role === 'user');
    if (!last) return '';
    if (typeof last.content === 'string') return last.content;
    if (Array.isArray(last.content)) {
      return (last.content as { type?: string; text?: string }[]).map((p) => p.text ?? '').join('');
    }
  } catch {
    // not JSON
  }
  return '';
}

function modelOf(body: string | null): string {
  try {
    return String((JSON.parse(body ?? '{}') as { model?: unknown }).model ?? 'model');
  } catch {
    return 'model';
  }
}

/** Minutes of Meeting draft returned when the system prompt asks for one (slice 6 meetings). */
export const FAKE_MOM_JSON = JSON.stringify({
  title: 'Budget review',
  participants: ['Moaaz', 'Sara'],
  topics: ['Budget'],
  decisions: ['Deliver on Thursday'],
  actionItems: [{ text: 'Send the proposal', owner: 'Sara', dueDate: null }],
  openIssues: ['Vendor price'],
});

/** Daily report summary and proposals returned when the system prompt asks for the daily report (slice 7). */
export const FAKE_REPORT_JSON = JSON.stringify({
  threads: [{ n: 1, bullets: ['E2E summary of the first conversation'] }],
  proposals: [
    { text: 'E2E proposal one: invoices are paid within 30 days', n: 1, agent: null },
    { text: 'E2E proposal two: the office opens at 8', n: 1, agent: null },
    { text: 'E2E proposal three: contracts are reviewed by Legal', n: 1, agent: null },
  ],
});

/** Search plan of a tracking run (slice 7). */
export const FAKE_PLAN_JSON = JSON.stringify({ queries: ['SAMA outsourcing circular'] });

/**
 * CR-009 statements of an owner message (RULE-078): every sentence that is not a question, without @mentions,
 * as the light model would list them.
 */
export function fakeStatementsJson(message: string): string {
  const statements = message
    .replace(/@\S+/gu, '')
    .split(/(?<=[.!?؟])\s+|\n+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !/[?؟]$/u.test(s));
  return JSON.stringify({ statements });
}

/** CR-032: what the light model would remember; only sentences about "Our company" are lasting facts here. */
export function fakeMemoriesJson(message: string): string {
  const memories = message
    .replace(/@\S+/gu, '')
    .split(/(?<=[.!?])\s+/u)
    .map((s) => s.trim())
    .filter((s) => s.startsWith('Our company'))
    .map((text) => ({ kind: 'fact', text }));
  return JSON.stringify({ memories });
}

/** Marker for prompts that need a fixed JSON answer (MoM, daily report, tracking plan, CR-009 statements). */
function jsonMarker(body: string | null): string | null {
  if (body?.includes('You read one message the owner wrote')) return `[[statements]]${lastUserText(body)}`;
  if (body?.includes('what is worth remembering for later talks')) return `[[memories]]${lastUserText(body)}`;
  if (body?.includes('Minutes of Meeting')) return '[[mom]]';
  if (body?.includes("owner's daily report")) return '[[report]]';
  if (body?.includes('You plan web searches')) return '[[plan]]';
  return null;
}

/** Questions already cut once: "[[cut]]" drops only the first stream, so Retry succeeds. */
const cutOnce = new Set<string>();

/** Reply pieces and timing for a question (see the markers above). */
export function fakeReply(
  model: string,
  question: string,
): { pieces: string[]; delayMs: number; cut: boolean } {
  const owner = question.split('\n\n---')[0] ?? question;
  const topic = owner
    .replace(/@\S+/gu, '')
    .replace(/\[\[\w+\]\]/gu, '')
    .trim()
    .slice(0, 60);
  if (question.startsWith('[[statements]]')) {
    return { pieces: [fakeStatementsJson(question.slice('[[statements]]'.length))], delayMs: 10, cut: false };
  }
  if (question.startsWith('[[memories]]')) {
    return { pieces: [fakeMemoriesJson(question.slice('[[memories]]'.length))], delayMs: 10, cut: false };
  }
  if (question.includes('[[mom]]')) return { pieces: [FAKE_MOM_JSON], delayMs: 10, cut: false };
  if (question.includes('[[report]]')) return { pieces: [FAKE_REPORT_JSON], delayMs: 10, cut: false };
  if (question.includes('[[plan]]')) return { pieces: [FAKE_PLAN_JSON], delayMs: 10, cut: false };
  if (question.includes('[[format]]'))
    return {
      pieces: [
        '## Plan\n\nI prepared a **meet',
        'ing** for *Riyadh*:\n\n- **Title:** Test\n- **Place:** Riyadh\n  - Room `B2`\n\n1. First\n2. Second\n\n',
        '| Day | Time |\n|---|---|\n| **Friday** | 15:00 |\n| Saturday | 09:30 |\n\nPress **Confirm**.',
      ],
      delayMs: 10,
      cut: false,
    };
  if (question.includes('[[slow]]')) {
    return { pieces: Array.from({ length: 60 }, (_, i) => `piece${i} `), delayMs: 120, cut: false };
  }
  const pieces = [`Answer from ${model}`, `: ${topic}`, '. Done.'];
  const cut = question.includes('[[cut]]') && !cutOnce.has(question);
  if (cut) cutOnce.add(question);
  return { pieces, delayMs: 40, cut };
}

function sse(events: (string | { delay: number } | { cut: true })[]): Response {
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      for (const e of events) {
        if (typeof e === 'string') controller.enqueue(encoder.encode(e));
        else if ('delay' in e) await wait(e.delay);
        else {
          controller.error(new Error('connection dropped'));
          return;
        }
      }
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } });
}

function anthropicStream(model: string, question: string): Response {
  const { pieces, delayMs, cut } = fakeReply(model, question);
  const data = (event: string, payload: unknown) => `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  const events: (string | { delay: number } | { cut: true })[] = [
    data('message_start', {
      type: 'message_start',
      message: {
        id: 'msg_fake',
        type: 'message',
        role: 'assistant',
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 120, output_tokens: 1 },
      },
    }),
    data('content_block_start', {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'text', text: '' },
    }),
  ];
  pieces.forEach((text, i) => {
    if (cut && i === 2) events.push({ cut: true });
    events.push({ delay: delayMs });
    events.push(
      data('content_block_delta', {
        type: 'content_block_delta',
        index: 0,
        delta: { type: 'text_delta', text },
      }),
    );
  });
  events.push(
    data('content_block_stop', { type: 'content_block_stop', index: 0 }),
    data('message_delta', {
      type: 'message_delta',
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: 30 },
    }),
    data('message_stop', { type: 'message_stop' }),
  );
  return sse(events);
}

function chatCompletionsStream(model: string, question: string): Response {
  const { pieces, delayMs, cut } = fakeReply(model, question);
  const chunk = (delta: unknown, finish: string | null) =>
    `data: ${JSON.stringify({ id: 'chatcmpl-fake', object: 'chat.completion.chunk', created: 1, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  const events: (string | { delay: number } | { cut: true })[] = [];
  pieces.forEach((content, i) => {
    if (cut && i === 2) events.push({ cut: true });
    events.push({ delay: delayMs });
    events.push(chunk(i === 0 ? { role: 'assistant', content } : { content }, null));
  });
  events.push(
    chunk({}, 'stop'),
    `data: ${JSON.stringify({ id: 'chatcmpl-fake', object: 'chat.completion.chunk', created: 1, model, choices: [], usage: { prompt_tokens: 120, completion_tokens: 30, total_tokens: 150, ...(question.includes('[[cost]]') ? { cost: 0.000345 } : {}) } })}\n\n`,
    'data: [DONE]\n\n',
  );
  return sse(events);
}

/** True when the request offers tools, the question asks for a lookup and no tool result is back yet. */
function hasToolResult(body: string | null): boolean {
  return (body ?? '').includes('"tool_result"') || (body ?? '').includes('"role":"tool"');
}

function wantsLookup(body: string | null, question: string): boolean {
  if (!question.includes('[[web]]') || hasToolResult(body)) return false;
  try {
    return Boolean((JSON.parse(body ?? '{}') as { tools?: unknown[] }).tools?.length);
  } catch {
    return false;
  }
}

/** Anthropic Messages stream asking for one `web_search` call. */
function anthropicToolCallStream(model: string): Response {
  const data = (event: string, payload: unknown) => `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  return sse([
    data('message_start', {
      type: 'message_start',
      message: {
        id: 'msg_tool',
        type: 'message',
        role: 'assistant',
        model,
        content: [],
        stop_reason: null,
        stop_sequence: null,
        usage: { input_tokens: 80, output_tokens: 1 },
      },
    }),
    data('content_block_start', {
      type: 'content_block_start',
      index: 0,
      content_block: { type: 'tool_use', id: 'toolu_web_1', name: 'web_search', input: {} },
    }),
    data('content_block_delta', {
      type: 'content_block_delta',
      index: 0,
      delta: {
        type: 'input_json_delta',
        partial_json: JSON.stringify({ query: 'SAMA outsourcing circular' }),
      },
    }),
    data('content_block_stop', { type: 'content_block_stop', index: 0 }),
    data('message_delta', {
      type: 'message_delta',
      delta: { stop_reason: 'tool_use', stop_sequence: null },
      usage: { output_tokens: 10 },
    }),
    data('message_stop', { type: 'message_stop' }),
  ]);
}

/** A Chat Completions stream that asks for one `web_search` call ("[[web]]" marker). */
function toolCallStream(model: string): Response {
  const chunk = (delta: unknown, finish: string | null) =>
    `data: ${JSON.stringify({ id: 'chatcmpl-tool', object: 'chat.completion.chunk', created: 1, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;
  return sse([
    chunk(
      {
        role: 'assistant',
        reasoning: 'I should look this up.', // as Groq names it
        tool_calls: [
          {
            index: 0,
            id: 'call_web_1',
            type: 'function',
            function: {
              name: 'web_search',
              arguments: JSON.stringify({ query: 'SAMA outsourcing circular' }),
            },
          },
        ],
      },
      null,
    ),
    chunk({}, 'tool_calls'),
    `data: ${JSON.stringify({ id: 'chatcmpl-tool', object: 'chat.completion.chunk', created: 1, model, choices: [], usage: { prompt_tokens: 80, completion_tokens: 10, total_tokens: 90 } })}\n\n`,
    'data: [DONE]\n\n',
  ]);
}

/** Fake Tavily / Brave answers (the e2e app is configured with fake search keys). */
function searchResponse(path: string): Response | null {
  const results = [
    {
      title: 'SAMA Rules on Outsourcing',
      url: 'https://www.sama.gov.sa/en-US/RulesInstructions/outsourcing',
      content: 'Banks must notify SAMA before material outsourcing.',
    },
  ];
  if (path === '/tavily/search') return json(200, { results });
  if (path === '/brave/res/v1/web/search') {
    return json(200, {
      web: { results: results.map((r) => ({ title: r.title, url: r.url, description: r.content })) },
    });
  }
  return null;
}

/** Realtime Broadcast messages received by the fake (e2e checks the server publishes live events). */
export const broadcasts: { topic: string; event: string }[] = [];

/** Telegram Bot API (slice 8, e2e): `/bot<token>/<method>` answered by one shared fake. */
export const telegramBot = new FakeBotApi();
/** CR-036: the bot service of Microsoft. */
export const teamsBot = new FakeBotService();

/** E-mails accepted by the fake Resend API (e2e). Subjects starting with "Monthly AI budget reached" are refused. */
export const emails: { to: string[]; subject: string; text: string }[] = [];

/**
 * CR-017 B3: a fake Pwned Passwords range API (`GET /range/{5 hex}`, lines `SUFFIX:COUNT`, padded with count 0).
 * `leaked` lists the passwords it knows; `down` makes it answer 503 (Q-17: accepted with a warning).
 */
export const pwnedPasswords = {
  leaked: ['password', 'password123', '12345678', 'qwertyuiop', 'iloveyou1'] as string[],
  down: false,
  requests: [] as string[],
};

function pwnedRange(prefix: string): Response {
  pwnedPasswords.requests.push(prefix);
  if (pwnedPasswords.down) return new Response('unavailable', { status: 503 });
  const lines = pwnedPasswords.leaked
    .map((p) => createHash('sha1').update(p, 'utf8').digest('hex').toUpperCase())
    .filter((h) => h.startsWith(prefix))
    .map((h) => `${h.slice(5)}:42`);
  lines.push(`${'0'.repeat(35)}:0`); // padding line (Add-Padding), never a match
  return new Response(lines.join('\r\n'), { status: 200, headers: { 'Content-Type': 'text/plain' } });
}

export function upstreamResponse(
  url: string,
  method: string,
  headers: Headers,
  body: string | null,
): Response {
  const path = new URL(url).pathname;
  const range = /^\/range\/([0-9A-F]{5})$/u.exec(path);
  if (range && method === 'GET') return pwnedRange(range[1]!);
  if (/^\/bot[^/]+\/\w+$/u.test(path) && method === 'POST') return telegramBot.handle(url, body);
  const calendar = calendarResponse(url, method, body);
  if (calendar) return calendar;
  const teams = teamsBot.handle(url, method, headers, body);
  if (teams) return teams;
  if (path.endsWith('/api/v1/auth/keys') && method === 'POST') {
    const parsed = JSON.parse(body ?? '{}') as { code?: string; code_verifier?: string };
    return parsed.code === 'good-code' && parsed.code_verifier
      ? json(200, { key: 'sk-valid-openrouter-key-9Zq1' })
      : json(403, { error: { message: 'Invalid code' } });
  }
  const realtime = /\/realtime\/v1\/api\/broadcast\/([^/]+)\/events\/([^/?]+)/u.exec(path);
  if (realtime && method === 'POST') {
    broadcasts.push({
      topic: decodeURIComponent(realtime[1] ?? ''),
      event: decodeURIComponent(realtime[2] ?? ''),
    });
    return new Response(null, { status: 202 });
  }
  if (path === '/emails' && method === 'POST') {
    const mail = JSON.parse(body ?? '{}') as { to?: string[]; subject?: string; text?: string };
    if (mail.subject?.startsWith('Monthly AI budget reached')) {
      return json(422, { name: 'validation_error', message: 'Simulated rejection' });
    }
    emails.push({ to: mail.to ?? [], subject: mail.subject ?? '', text: mail.text ?? '' });
    return json(200, { id: `email_${emails.length}` });
  }
  const search = searchResponse(path);
  if (search) return search;
  const key = keyFrom(headers);
  if (key.startsWith('sk-down')) throw new TypeError('fetch failed');
  if (key.startsWith('sk-revoked'))
    return json(401, { error: { message: `Invalid API key provided: ${key}` } });
  if (key.startsWith('sk-nocredit')) {
    return path.endsWith('/key')
      ? json(200, { data: { limit_remaining: 0 } })
      : json(429, { error: { code: 'insufficient_quota', message: 'You exceeded your current quota' } });
  }
  if (key.startsWith('sk-busy')) return json(429, { error: { message: 'Rate limit reached' } });
  if (key.startsWith('sk-valid') && method === 'POST' && path.endsWith('/messages')) {
    const question = jsonMarker(body) ?? lastUserText(body);
    if (wantsLookup(body, question)) return anthropicToolCallStream(modelOf(body));
    return anthropicStream(modelOf(body), hasToolResult(body) ? 'Banks must notify SAMA [W1]' : question);
  }
  if (key.startsWith('sk-valid') && method === 'POST' && path.endsWith('/chat/completions')) {
    // DEF-047: Groq refuses a message with a property it does not know.
    if (path.startsWith('/groq/') && body?.includes('"reasoning_content"'))
      return json(400, {
        error: { message: "property 'reasoning_content' is unsupported", type: 'invalid_request_error' },
      });
    const question = jsonMarker(body) ?? lastUserText(body);
    if (wantsLookup(body, question)) return toolCallStream(modelOf(body));
    return chatCompletionsStream(
      modelOf(body),
      hasToolResult(body) ? 'Banks must notify SAMA [W1]' : question,
    );
  }
  if (key.startsWith('sk-valid'))
    return path.endsWith('/key') ? json(200, { data: { limit_remaining: null } }) : json(200, modelList(url));
  return json(401, { error: { message: 'Unauthorized' } });
}

/** Transcriptions answered by the fake speech service (tests read the language hints sent). */
export const transcriptions: {
  language: string | null;
  bytes: number;
  model: string;
  /** CR-015: the `prompt` field sent with the clip (the Arabic vocabulary hint), or null. */
  prompt: string | null;
  temperature: string | null;
}[] = [];

/** Fake transcription text for a request (see the module comment). */
export function fakeTranscript(language: string | null, silent: boolean): string {
  if (silent) return '';
  if (language === 'ar') return 'ناقشنا الميزانية واتفقنا على موعد التسليم يوم الخميس.';
  if (language === 'en') return 'We discussed the budget and agreed the delivery date is Thursday.';
  return 'ناقشنا الميزانية واتفقنا أن سارة ترسل العرض قبل الخميس، the proposal deadline.';
}

/** True for a PCM WAV whose samples are all the same value (silence). */
function silentWav(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 45 || String.fromCharCode(...bytes.slice(0, 4)) !== 'RIFF') return false;
  const first = bytes[44];
  return bytes.slice(44).every((b) => b === first);
}

/** DEF-056: answers for the next transcriptions, first in first out; empty = the usual fake text. */
export const speechAnswers: Record<string, unknown>[] = [];

export async function transcriptionResponse(headers: Headers, form: FormData): Promise<Response> {
  const key = keyFrom(headers);
  if (key.startsWith('sk-busy')) return json(429, { error: { message: 'Rate limit reached' } });
  if (key.startsWith('sk-revoked')) return json(401, { error: { message: 'Invalid API key' } });
  if (key.startsWith('sk-nocredit')) return json(429, { error: { code: 'insufficient_quota' } });
  if (key.startsWith('sk-down')) return json(503, { error: { message: 'Service unavailable' } });
  if (!key.startsWith('sk-valid')) return json(401, { error: { message: 'Unauthorized' } });
  const file = form.get('file');
  const bytes = file instanceof Blob ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array();
  const language = typeof form.get('language') === 'string' ? (form.get('language') as string) : null;
  const prompt = typeof form.get('prompt') === 'string' ? (form.get('prompt') as string) : null;
  transcriptions.push({
    language,
    bytes: bytes.byteLength,
    model: String(form.get('model') ?? ''),
    prompt,
    temperature: typeof form.get('temperature') === 'string' ? (form.get('temperature') as string) : null,
  });
  const scripted = speechAnswers.shift();
  if (scripted) return json(200, scripted);
  // EC-094: a key starting "sk-valid-echo" plays the provider that answers a silent clip with the prompt itself.
  const silent = silentWav(bytes);
  const text =
    silent && prompt && key.startsWith('sk-valid-echo') ? prompt : fakeTranscript(language, silent);
  return json(200, { text, language: language === 'ar' ? 'arabic' : 'english', duration: 4.2 });
}

export function createFakeFetch(calls: UpstreamCall[] = []): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    calls.push({ url, method });
    if (init?.body instanceof FormData && url.endsWith('/audio/transcriptions')) {
      return transcriptionResponse(new Headers(init.headers), init.body);
    }
    return upstreamResponse(
      url,
      method,
      new Headers(init?.headers),
      init?.body instanceof URLSearchParams
        ? init.body.toString()
        : ((init?.body as string | undefined) ?? null),
    );
  }) as typeof fetch;
}
