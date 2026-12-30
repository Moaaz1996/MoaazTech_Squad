/** The themes with a light and with a dark page (CR-034, FR-187; design-system.md §12). */
export const LIGHT_THEMES = ['light', 'sky', 'sand', 'blossom'] as const;
export const DARK_THEMES = ['dark', 'midnight', 'ocean', 'sunset', 'gold'] as const;
/** FR-100, FR-187: appearance choices; `auto` follows the device: Light or Dark (ADR-020). */
export const UI_THEMES = ['auto', ...LIGHT_THEMES, ...DARK_THEMES] as const;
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
