/**
 * CR-028 (ADR-045 §3): the pages of the user app that the platform owner's workspace has, under `/admin/workspace`. The other
 * addresses of the user app do not exist in the portal: AI settings are its own page, anything else is its start page.
 */
export const WORKSPACE_HOME = '/admin/workspace';
const PAGES = ['/chat', '/knowledge', '/coordinator', '/notifications'];

export function workspacePath(path: string): string {
  if (path === '/settings/ai' || path === '/settings/ai#guide') return '/admin/ai-connections';
  const has = PAGES.some(
    (page) => path === page || path.startsWith(`${page}/`) || path.startsWith(`${page}?`),
  );
  return has ? `${WORKSPACE_HOME}${path}` : '/admin';
}
