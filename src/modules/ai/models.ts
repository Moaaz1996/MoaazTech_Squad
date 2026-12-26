import type { AiProvider } from '@/modules/privacy';

import {
  classifyFailure,
  endpointFor,
  providerMessage,
  type KeyTestInput,
  type ProviderHttp,
  type TestErrorCode,
} from './provider-test';

/** API-021 ModelInfo. */
export interface ModelInfo {
  id: string;
  name: string;
  contextWindow: number | null;
  supportsTools: boolean | null;
  /** The provider says if the model can use its own web search (Anthropic); missing when it does not say. */
  webSearch?: boolean;
}

export type ModelListResult =
  { ok: true; models: ModelInfo[] } | { ok: false; errorCode: TestErrorCode; providerMessage: string | null };

/** Upper bound on the list we keep; providers list far fewer chat models. */
export const MAX_MODELS = 2000;

const OPENROUTER_MODELS = 'https://openrouter.ai/api/v1/models';

/** The provider's model-list endpoint (a free metadata call, never a generation). */
export function modelsEndpoint(
  input: KeyTestInput,
  upstreamOrigin?: string,
): { url: string; headers: Record<string, string> } {
  if (input.provider === 'openrouter') {
    const url = upstreamOrigin ? `${upstreamOrigin}/openrouter/api/v1/models` : OPENROUTER_MODELS;
    return { url, headers: { authorization: `Bearer ${input.apiKey}` } };
  }
  const endpoint = endpointFor(input, upstreamOrigin);
  const url = new URL(endpoint.url);
  if (input.provider === 'anthropic') url.searchParams.set('limit', '1000');
  if (input.provider === 'google') url.searchParams.set('pageSize', '1000');
  return { url: url.toString(), headers: endpoint.headers };
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function int(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function records(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value)
    ? value.filter((v): v is Record<string, unknown> => typeof v === 'object' && v !== null)
    : [];
}

/** Anthropic: `capabilities.server_tools.web_search.supported`. */
function reportedWebSearch(model: Record<string, unknown>): boolean | undefined {
  const { server_tools: tools } = (model.capabilities ?? {}) as {
    server_tools?: { web_search?: { supported?: unknown } } | null;
  };
  const supported = tools?.web_search?.supported;
  return typeof supported === 'boolean' ? supported : undefined;
}

/** Maps each provider's response to ModelInfo. Unknown fields are ignored; entries without an id are dropped. */
export function parseModels(provider: AiProvider, body: unknown): ModelInfo[] {
  const root = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  let models: ModelInfo[];
  switch (provider) {
    case 'google':
      models = records(root.models).flatMap((m) => {
        const methods = Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : null;
        if (methods && !methods.includes('generateContent')) return []; // embeddings etc.
        const id = str(m.name)?.replace(/^models\//, '');
        if (!id) return [];
        return [
          { id, name: str(m.displayName) ?? id, contextWindow: int(m.inputTokenLimit), supportsTools: null },
        ];
      });
      break;
    case 'openrouter':
      models = records(root.data).flatMap((m) => {
        const id = str(m.id);
        if (!id) return [];
        // DEF-019: models that do not answer with text (image, audio, embeddings) are not chat models.
        const architecture = (m.architecture ?? {}) as Record<string, unknown>;
        const outputs = Array.isArray(architecture.output_modalities) ? architecture.output_modalities : null;
        if (outputs && !outputs.includes('text')) return [];
        const params = Array.isArray(m.supported_parameters) ? m.supported_parameters : null;
        return [
          {
            id,
            name: str(m.name) ?? id,
            contextWindow: int(m.context_length),
            supportsTools: params ? params.includes('tools') : null,
          },
        ];
      });
      break;
    default:
      // Anthropic, OpenAI, Groq and OpenAI-compatible endpoints: { data: [{ id, … }] }.
      models = records(root.data).flatMap((m) => {
        const id = str(m.id);
        if (!id) return [];
        const webSearch = provider === 'anthropic' ? reportedWebSearch(m) : undefined;
        return [
          {
            id,
            name: str(m.display_name) ?? str(m.name) ?? id,
            contextWindow: int(m.context_window) ?? int(m.context_length) ?? int(m.max_input_tokens),
            supportsTools: null,
            ...(webSearch === undefined ? {} : { webSearch }),
          },
        ];
      });
  }
  const unique = new Map<string, ModelInfo>();
  for (const m of models) if (!unique.has(m.id)) unique.set(m.id, m); // first entry wins
  return [...unique.values()].sort((a, b) => a.name.localeCompare(b.name, 'en')).slice(0, MAX_MODELS);
}

export async function fetchModels(input: KeyTestInput, http: ProviderHttp): Promise<ModelListResult> {
  const endpoint = modelsEndpoint(input, http.upstreamOrigin);
  let res: Response;
  try {
    res = await http.fetch(endpoint.url, {
      method: 'GET',
      headers: { accept: 'application/json', ...endpoint.headers },
      signal: AbortSignal.timeout(http.timeoutMs ?? 10_000),
      cache: 'no-store',
      redirect: 'error',
    });
  } catch {
    return { ok: false, errorCode: 'AI_TIMEOUT', providerMessage: null };
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (res.ok) return { ok: true, models: parseModels(input.provider, body) };
  return {
    ok: false,
    errorCode: classifyFailure(res.status, body),
    providerMessage: providerMessage(body, input.apiKey),
  };
}
