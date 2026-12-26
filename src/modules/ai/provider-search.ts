import { anthropic } from '@ai-sdk/anthropic';
import { openai } from '@ai-sdk/openai';
import type { ToolSet } from 'ai';

import type { AiProvider } from '@/modules/privacy';

import type { ModelInfo } from './models';

/**
 * The AI provider's own web search (ADR-041 §1, §2; RULE-131). It runs inside the model call, on the customer's key. Only
 * Anthropic and OpenAI have it here; the model list of Anthropic says which models can search, and for OpenAI the documented
 * model families do. When a listed model cannot search after all, the provider refuses the call and the gateway goes on
 * without it (EC-235).
 */
const SEARCHES: Partial<Record<AiProvider, RegExp>> = {
  anthropic: /^claude-(?!instant|2|3-(?:opus|sonnet|haiku))/u,
  openai: /^gpt-(?:4o|4\.1|[5-9])(?!.*(?:nano|audio|realtime|search|transcribe|tts|image))/u,
};

export function supportsProviderSearch(
  provider: AiProvider,
  model: Pick<ModelInfo, 'id' | 'webSearch'>,
): boolean {
  const family = SEARCHES[provider];
  return family !== undefined && (model.webSearch ?? family.test(model.id.toLowerCase()));
}

/** The search tool of a provider for one call. `maxUses` is what RULE-015 leaves for this reply. */
export function providerSearchTool(provider: AiProvider, maxUses: number) {
  if (provider === 'anthropic')
    return { tools: { web_search: anthropic.tools.webSearch_20250305({ maxUses }) } as ToolSet };
  return {
    tools: { web_search: openai.tools.webSearch() } as ToolSet,
    // The Responses API keeps every answer for 30 days unless it is told not to.
    providerOptions: { openai: { maxToolCalls: maxUses, store: false } },
  };
}

export interface ProviderSource {
  title: string;
  url: string;
  /** The passage behind the statement, or the statement itself when the provider gives no passage. */
  snippet: string;
}

interface Citation {
  source: { sourceType: string; url?: string; title?: string };
  citedText?: string;
  startIndex?: number;
}

const SNIPPET_CHARS = 600;
/** Sources that were read but not cited are shown only when the answer cites none. */
const UNCITED_SOURCES = 5;

/** What the provider searched and cited during one reply. One object per reply; the gateway fills it. */
export class ProviderSearch {
  /** Calls of the search tool, failed ones too: they count for RULE-015. */
  calls = 0;
  /** Searches that gave results. The provider bills these to the customer. */
  searches = 0;
  /** EC-235: the provider refused its search tool (for example switched off in the customer's organization). */
  refused = false;
  private cited: ProviderSource[] = [];
  private read: ProviderSource[] = [];

  /** `otherwise`: what a refused search is replaced with, the platform's search or none. */
  constructor(
    readonly maxUses: number,
    readonly otherwise: 'platform' | 'none',
  ) {}

  get left(): number {
    return this.maxUses - this.calls;
  }

  get sources(): ProviderSource[] {
    return this.cited.length > 0 ? this.cited : this.read.slice(0, UNCITED_SOURCES);
  }

  /** A new attempt writes a new answer; the searches made so far still count. */
  restart(): void {
    this.cited = [];
    this.read = [];
  }

  called(): void {
    this.calls += 1;
  }

  /** OpenAI also reports pages it opens or looks through; only a search is a search. */
  answered(output: unknown): void {
    const action = (output as { action?: { type?: string } } | null)?.action?.type;
    if (action === undefined || action === 'search') this.searches += 1;
  }

  found(source: { sourceType: string; url?: string; title?: string }): void {
    add(this.read, source, '');
  }

  /**
   * The citations of a piece of the answer. Anthropic gives them beside the text, so the answer gets their numbers here;
   * OpenAI writes its links into the text itself.
   */
  cite(text: string, citations: readonly Citation[]): string {
    const numbers = new Set<number>();
    for (const c of citations) {
      const passage =
        c.citedText ?? text.slice(Math.max(0, (c.startIndex ?? text.length) - 300), c.startIndex);
      const n = add(this.cited, c.source, passage);
      if (n && c.startIndex === undefined) numbers.add(n);
    }
    return [...numbers].map((n) => ` [W${n}]`).join('');
  }
}

/** Adds a web page once; its number in the list, or null when it is no web page. */
function add(
  list: ProviderSource[],
  source: { sourceType: string; url?: string; title?: string },
  passage: string,
): number | null {
  const url = source.url ?? '';
  if (source.sourceType !== 'url' || !URL.canParse(url) || url.length > 2048) return null;
  const { protocol, hostname } = new URL(url);
  if (protocol !== 'https:' && protocol !== 'http:') return null;
  const known = list.findIndex((s) => s.url === url);
  if (known >= 0) return known + 1;
  return list.push({
    title: source.title?.trim().slice(0, 300) || hostname,
    url,
    snippet: passage.replace(/\s+/gu, ' ').trim().slice(0, SNIPPET_CHARS),
  });
}
