import { AppError } from './errors';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_HEADER_VALUE = 'msq';

/**
 * CSRF defence for cookie-authenticated, state-changing requests (ADR-004, api-documentation.md §1):
 * the request must carry `X-Requested-With: msq` and an `Origin` equal to the app origin.
 */
export function assertCsrf(request: Request, allowedOrigin: string): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  const header = request.headers.get(CSRF_HEADER);
  const origin = request.headers.get('origin');
  if (header !== CSRF_HEADER_VALUE || origin !== allowedOrigin) throw new AppError('CSRF_CHECK_FAILED');
}
