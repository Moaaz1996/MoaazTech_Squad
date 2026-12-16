/**
 * CR-017 RULE-093 (owner decisions Q-21, Q-22 of 2026-12-15): the 13 categories of "Delete everything", in the
 * dialog's order (openapi.yaml `DeleteCategory`, data-model.md §2.10, CR-017 §3.7). Shared by the server (what each
 * category removes, `modules/privacy/account-data.ts`) and the dialog (tick boxes and summary,
 * `components/privacy-centre.tsx`); this file holds no server code.
 *
 * The account, its e-mail address, the password, the sign-in settings (authenticator-app setting and factor) and the
 * sessions are never a category: they can never be removed this way.
 */
export const DELETE_CATEGORIES = [
  'chats',
  'knowledge',
  'notes_tasks',
  'reminders',
  'meetings',
  'reports_tracking',
  'notifications',
  'agents',
  'ai_connections',
  'telegram',
  'exports',
  'activity_log',
  'preferences',
] as const;
export type DeleteCategory = (typeof DELETE_CATEGORIES)[number];

export function isDeleteCategory(value: unknown): value is DeleteCategory {
  return typeof value === 'string' && (DELETE_CATEGORIES as readonly string[]).includes(value);
}

/** The categories in the dialog's order, without repeats (the order of a request does not matter). */
export function orderedCategories(values: Iterable<DeleteCategory>): DeleteCategory[] {
  const chosen = new Set(values);
  return DELETE_CATEGORIES.filter((c) => chosen.has(c));
}

/**
 * EC-147: categories whose removal changes data that stays (the effect is named in the summary before the phrase).
 * `agents` and `chats` have two effects depending on what else is ticked: knowledge only removed custom agents could
 * use goes to the Trash unless Knowledge is ticked as well.
 */
export const CATEGORIES_WITH_EFFECTS: readonly DeleteCategory[] = [
  'chats',
  'knowledge',
  'reminders',
  'meetings',
  'reports_tracking',
  'agents',
  'ai_connections',
  'telegram',
  'activity_log',
  'preferences',
];
