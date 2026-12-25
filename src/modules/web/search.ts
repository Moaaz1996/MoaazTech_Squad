import type { Db } from '@/lib/db/types';
import { logger } from '@/lib/logger';
import type { Clock } from '@/lib/time/clock';

/**
 * Web search adapters (ADR-009): Tavily first, Brave Search when Tavily fails or is out of quota. Only the
 * guarded query is sent (RULE-013). Each lookup has one time limit for both services (RULE-015: 20 s).
 */
export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

export type SearchProviderName = 'tavily' | 'brave';

export interface SearchProvider {
  readonly name: SearchProviderName;
  /** Throws on any failure (HTTP error, timeout, malformed answer). */
  search(query: string, signal: AbortSignal): Promise<SearchResult[]>;
}

export const MAX_RESULTS = 5;
const SNIPPET_CHARS = 600;

export interface HttpOptions {
  apiKey: string;
  fetch: typeof fetch;
  /** Test-only origin replacing the service origin (e2e fakes). */
  upstreamOrigin?: string;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function clean(results: { title: unknown; url: unknown; snippet: unknown }[]): SearchResult[] {
  return results
    .map((r) => ({
      title: str(r.title).trim().slice(0, 300),
      url: str(r.url).trim(),
      snippet: str(r.snippet).replace(/\s+/gu, ' ').trim().slice(0, SNIPPET_CHARS),
    }))
    .filter((r) => /^https?:\/\//u.test(r.url) && r.url.length <= 2048)
    .map((r) => ({ ...r, title: r.title || new URL(r.url).hostname }))
    .slice(0, MAX_RESULTS);
}

export class TavilySearch implements SearchProvider {
  readonly name = 'tavily' as const;
  constructor(private readonly options: HttpOptions) {}

  async search(query: string, signal: AbortSignal): Promise<SearchResult[]> {
    const origin = this.options.upstreamOrigin
      ? `${this.options.upstreamOrigin}/tavily`
      : 'https://api.tavily.com';
    const res = await this.options.fetch(`${origin}/search`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${this.options.apiKey}` },
      body: JSON.stringify({ query, search_depth: 'basic', max_results: MAX_RESULTS, include_answer: false }),
      signal,
    });
    if (!res.ok) throw new Error(`TAVILY_${res.status}`);
    const body = (await res.json()) as { results?: { title?: unknown; url?: unknown; content?: unknown }[] };
    if (!Array.isArray(body.results)) throw new Error('TAVILY_MALFORMED');
    return clean(body.results.map((r) => ({ title: r.title, url: r.url, snippet: r.content })));
  }
}

export class BraveSearch implements SearchProvider {
  readonly name = 'brave' as const;
  constructor(private readonly options: HttpOptions) {}

  async search(query: string, signal: AbortSignal): Promise<SearchResult[]> {
    const origin = this.options.upstreamOrigin
      ? `${this.options.upstreamOrigin}/brave`
      : 'https://api.search.brave.com';
    const url = new URL(`${origin}/res/v1/web/search`);
    url.searchParams.set('q', query);
    url.searchParams.set('count', String(MAX_RESULTS));
    const res = await this.options.fetch(url.toString(), {
      headers: { accept: 'application/json', 'x-subscription-token': this.options.apiKey },
      signal,
    });
    if (!res.ok) throw new Error(`BRAVE_${res.status}`);
    const body = (await res.json()) as {
      web?: { results?: { title?: unknown; url?: unknown; description?: unknown }[] };
    };
    const results = body.web?.results ?? [];
    if (!Array.isArray(results)) throw new Error('BRAVE_MALFORMED');
    return clean(
      results.map((r) => ({
        title: r.title,
        url: r.url,
        snippet: str(r.description).replace(/<[^>]+>/gu, ''),
      })),
    );
  }
}

export type LookupOutcome =
  | { ok: true; provider: SearchProviderName; results: SearchResult[] }
  | { ok: false; reason: 'timeout' | 'failed' | 'not_configured' }
  | { ok: false; reason: 'limit'; limit: SearchLimit };

/** RULE-131, RULE-157: whose searches of the month are used up: the person's own (plan or part) or the whole team's. */
export type SearchLimit = 'own' | 'team';

type Reservation = { reservation_id: string; refused: null } | { reservation_id: null; refused: SearchLimit };

/** RULE-015: each lookup stops after 20 seconds and then counts as failed. */
export const LOOKUP_TIMEOUT_MS = 20_000;

export interface WebSearchDeps {
  db: Db;
  clock: Clock;
  providers: SearchProvider[];
  timeoutMs?: number;
  /** TD-025: quota alert check after each counted lookup (UsageAlerts); never affects the lookup. */
  afterLookup?: (accountId: string, provider: SearchProviderName) => Promise<void>;
}

/**
 * Runs one lookup with fallback across providers, inside one time limit. RULE-131: it takes one search of the month before
 * anything is sent and gives it back when no service answered; the fallback belongs to the same search (ADR-041 §3).
 */
export class WebSearch {
  constructor(private readonly deps: WebSearchDeps) {}

  get configured(): boolean {
    return this.deps.providers.length > 0;
  }

  get timeoutMs(): number {
    return this.deps.timeoutMs ?? LOOKUP_TIMEOUT_MS;
  }

  async lookup(accountId: string, query: string, outer?: AbortSignal): Promise<LookupOutcome> {
    if (!this.configured) return { ok: false, reason: 'not_configured' };
    const taken = await this.reserve();
    if (!taken) return { ok: false, reason: 'failed' };
    if (taken.refused) return { ok: false, reason: 'limit', limit: taken.refused };
    const outcome = await this.run(accountId, query, outer);
    if (!outcome.ok) await this.release(taken.reservation_id);
    return outcome;
  }

  /** Null when the count is not possible: then nothing is searched, so the limit always holds. */
  private async reserve(): Promise<Reservation | null> {
    try {
      const [row] = await this.deps.db.query<Reservation>(`select * from app.reserve_platform_search($1)`, [
        this.deps.clock.now(),
      ]);
      return row ?? null;
    } catch (error) {
      logger.error({ event: 'web.reserve_failed', errorType: (error as Error).name });
      return null;
    }
  }

  private async release(id: string): Promise<void> {
    await this.deps.db
      .query(`select app.release_platform_search($1, $2)`, [id, this.deps.clock.now()])
      .catch((error: Error) => logger.error({ event: 'web.release_failed', errorType: error.name }));
  }

  private async run(accountId: string, query: string, outer?: AbortSignal): Promise<LookupOutcome> {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);
    const onOuter = () => controller.abort();
    outer?.addEventListener('abort', onOuter, { once: true });
    try {
      for (const provider of this.deps.providers) {
        if (controller.signal.aborted) break;
        try {
          const results = await abortable(provider.search(query, controller.signal), controller.signal);
          await this.count(accountId, provider.name, false);
          return { ok: true, provider: provider.name, results };
        } catch (error) {
          await this.count(accountId, provider.name, true);
          logger.warn({
            event: 'web.lookup_failed',
            provider: provider.name,
            errorType: (error as Error).name,
          });
        }
      }
      return { ok: false, reason: timedOut ? 'timeout' : 'failed' };
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener('abort', onOuter);
    }
  }

  private async count(accountId: string, provider: SearchProviderName, failed: boolean): Promise<void> {
    const now = this.deps.clock.now();
    const month = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-01`;
    await this.deps.db
      .query(
        `insert into ops.web_search_usage (account_id, usage_month, provider, lookups, failures)
         values ($1, $2, $3, 1, $4)
         on conflict (account_id, usage_month, provider)
         do update set lookups = ops.web_search_usage.lookups + 1,
                       failures = ops.web_search_usage.failures + excluded.failures`,
        [accountId, month, provider, failed ? 1 : 0],
      )
      .catch(() => undefined);
    await this.deps.afterLookup?.(accountId, provider).catch(() => undefined);
  }
}

/** Rejects as soon as the signal aborts, even if the provider ignores it. */
function abortable<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error instanceof Error ? error : new Error('SEARCH_FAILED'));
      },
    );
  });
}

/** Providers from configuration, in ADR-009 order. */
export function searchProvidersFromEnv(
  env: { TAVILY_API_KEY?: string; BRAVE_SEARCH_API_KEY?: string },
  http: { fetch: typeof fetch; upstreamOrigin?: string },
): SearchProvider[] {
  const providers: SearchProvider[] = [];
  if (env.TAVILY_API_KEY) providers.push(new TavilySearch({ apiKey: env.TAVILY_API_KEY, ...http }));
  if (env.BRAVE_SEARCH_API_KEY)
    providers.push(new BraveSearch({ apiKey: env.BRAVE_SEARCH_API_KEY, ...http }));
  return providers;
}
