import type { Instrumentation } from 'next';

/** RULE-125 (ADR-033): a page that could not be shown is on the Logs page. API routes answer for themselves (`withApi`). */
export const onRequestError: Instrumentation.onRequestError = async (error, _request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || context.routeType !== 'render') return;
  const { recordPageError } = await import('./app/_server/page-errors');
  await recordPageError(error, context.routePath);
};
