/**
 * CR-011 FR-101 (design-system.md §7.1, D-5): the side menu is folded or unfolded per device, remembered in a small
 * cookie that is read on the server (no layout shift) and written by the browser when the owner presses the
 * collapse button. Not sensitive, so not HttpOnly.
 */
export const SIDEBAR_COOKIE = 'msq_sidebar';
export const SIDEBAR_STATES = ['collapsed', 'expanded'] as const;
export type SidebarState = (typeof SIDEBAR_STATES)[number];
export const DEFAULT_SIDEBAR_STATE: SidebarState = 'expanded';
/** One year, in seconds. */
export const SIDEBAR_COOKIE_MAX_AGE = 365 * 24 * 60 * 60;

/** Any missing or unknown value means the default (expanded). */
export function parseSidebarState(value: string | undefined | null): SidebarState {
  return value === 'collapsed' || value === 'expanded' ? value : DEFAULT_SIDEBAR_STATE;
}

/** The `document.cookie` string that saves the state; `Secure` on HTTPS pages. */
export function serializeSidebarCookie(
  state: SidebarState,
  { secure = false }: { secure?: boolean } = {},
): string {
  const value = parseSidebarState(state);
  return `${SIDEBAR_COOKIE}=${value}; Path=/; Max-Age=${SIDEBAR_COOKIE_MAX_AGE}; SameSite=Lax${secure ? '; Secure' : ''}`;
}
