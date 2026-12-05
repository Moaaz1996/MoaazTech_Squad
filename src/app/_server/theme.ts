import { isAppError } from '@/lib/errors';
import { DEFAULT_UI_THEME, type UiTheme } from '@/lib/theme';

import { container } from './container';
import { currentUser } from './session';

/**
 * CR-011 FR-100 / ADR-020: the theme the server renders as `<html data-theme>`: the signed-in owner's saved
 * choice, `auto` for signed-out pages (CR-011 D-3).
 */
export async function themeForRequest(): Promise<UiTheme> {
  const user = await currentUser();
  if (!user) return DEFAULT_UI_THEME;
  try {
    return (await container().settings.get(user.accountId)).uiTheme;
  } catch (error) {
    if (isAppError(error) && error.code === 'NOT_FOUND') return DEFAULT_UI_THEME;
    throw error;
  }
}
