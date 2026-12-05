import { describe, expect, it } from 'vitest';

import { DEFAULT_UI_THEME, isUiTheme, UI_THEMES } from './theme';

describe('appearance choices (CR-011)', () => {
  it('FR-100 TC-243 light, dark and auto; default auto for signed-out pages', () => {
    expect(UI_THEMES).toEqual(['light', 'dark', 'auto']);
    expect(DEFAULT_UI_THEME).toBe('auto');
    expect(UI_THEMES.every(isUiTheme)).toBe(true);
    for (const value of ['Dark', 'system', '', null, undefined, 1]) expect(isUiTheme(value)).toBe(false);
  });
});
