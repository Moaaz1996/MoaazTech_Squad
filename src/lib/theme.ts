/** CR-011 FR-100: appearance choices; `auto` follows the device colour scheme (ADR-020). */
export const UI_THEMES = ['light', 'dark', 'auto'] as const;
export type UiTheme = (typeof UI_THEMES)[number];

/** The theme for pages without a signed-in owner (CR-011 D-3). */
export const DEFAULT_UI_THEME: UiTheme = 'auto';

export function isUiTheme(value: unknown): value is UiTheme {
  return typeof value === 'string' && (UI_THEMES as readonly string[]).includes(value);
}

/**
 * CR-022 (FR-156): the choice of a staff member in the admin portal. Staff have no settings row (ADR-042), so it is kept on
 * the device, for the portal's own address only. Not sensitive, so not HttpOnly: the browser writes it.
 */
export const THEME_COOKIE = 'msq_theme';

export function serializeThemeCookie(theme: UiTheme, { secure = false }: { secure?: boolean } = {}): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=${365 * 24 * 60 * 60}; SameSite=Lax${secure ? '; Secure' : ''}`;
}
