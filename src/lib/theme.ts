/** CR-011 FR-100: appearance choices; `auto` follows the device colour scheme (ADR-020). */
export const UI_THEMES = ['light', 'dark', 'auto'] as const;
export type UiTheme = (typeof UI_THEMES)[number];

/** The theme for pages without a signed-in owner (CR-011 D-3). */
export const DEFAULT_UI_THEME: UiTheme = 'auto';

export function isUiTheme(value: unknown): value is UiTheme {
  return typeof value === 'string' && (UI_THEMES as readonly string[]).includes(value);
}
