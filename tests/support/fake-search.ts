import type { SearchProvider, SearchProviderName, SearchResult } from '@/modules/web';

/** Scripted search service for tests (no network): results, failures and slow answers. */
export class FakeSearch implements SearchProvider {
  readonly queries: string[] = [];
  mode: 'ok' | 'fail' | 'empty' | 'slow' = 'ok';
  slowMs = 25_000;
  results: SearchResult[] = [
    {
      title: 'SAMA outsourcing rules',
      url: 'https://www.sama.gov.sa/en-US/Laws/outsourcing',
      snippet: 'Rules on outsourcing.',
    },
  ];

  constructor(readonly name: SearchProviderName) {}

  async search(query: string, signal: AbortSignal): Promise<SearchResult[]> {
    this.queries.push(query);
    if (this.mode === 'fail') throw new Error('search down');
    if (this.mode === 'empty') return [];
    if (this.mode === 'slow') {
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, this.slowMs);
        signal.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    }
    return this.results;
  }

  reset(): void {
    this.queries.length = 0;
    this.mode = 'ok';
  }
}
