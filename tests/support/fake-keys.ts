/**
 * Made-up API keys for tests. They are not secrets.
 *
 * Secret scanners flag string literals that look like API keys, so tests must not write keys such as
 * `'sk-valid-…'` inline. Build them here instead and import them. The owner approved this convention on
 * 2026-11-28 after two false positives (see .gitleaksignore).
 */
export function fakeKey(...parts: string[]): string {
  return ['sk', 'valid', ...parts].join('-');
}

/** The key the shared AI-connection fixtures store (`addConnection`, `storeSecret` helpers). */
export const FAKE_PRIMARY_KEY = fakeKey('primary', 'a9F2');
