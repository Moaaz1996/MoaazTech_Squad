import { describe, expect, it } from 'vitest';

import { DEFAULT_UI_THEME, isUiTheme, UI_THEMES } from './theme';

describe('appearance choices (CR-011)', () => {
  it('FR-100 FR-187 TC-243 TC-563 auto, four light and five dark themes; default auto for signed-out pages', () => {
    expect(UI_THEMES).toEqual([
      'auto',
      'light',
      'sky',
      'sand',
      'blossom',
      'dark',
      'midnight',
      'ocean',
      'sunset',
      'gold',
    ]);
    expect(DEFAULT_UI_THEME).toBe('auto');
    expect(UI_THEMES.every(isUiTheme)).toBe(true);
    for (const value of ['Dark', 'system', '', null, undefined, 1]) expect(isUiTheme(value)).toBe(false);
  });
});
