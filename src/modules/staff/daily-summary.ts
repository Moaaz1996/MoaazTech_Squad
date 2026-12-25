import type { Locale } from '@/lib/i18n/config';
import { messagesFor } from '@/lib/i18n/messages';
import { DEFAULT_TIME_ZONE, formatDateTime } from '@/lib/time/zones';

/** What the daily summary can tell (DEV-261), in the order of the e-mail. */
export const DAILY_SUMMARY_TOPICS = ['new_accounts', 'trials_ending', 'staff_changes', 'errors'] as const;
export type DailySummaryTopic = (typeof DAILY_SUMMARY_TOPICS)[number];

/** Counts, actions and codes only (RULE-116); null: the platform owner does not want this topic. */
export interface DailySummaryFacts {
  newAccounts: { personal: number; teams: number; waiting: number } | null;
  trialsEnding: { count: number; first: string | null } | null;
  staffChanges: { count: number; items: { email: string | null; action: string; count: number }[] } | null;
  errors: { count: number; items: { action: string; code: string; count: number }[] } | null;
}

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (all, name: string) => String(values[name] ?? all));

/** The subject and paragraphs of the e-mail; null when nothing happened, then no e-mail goes out. */
export function dailySummaryMail(
  facts: DailySummaryFacts,
  locale: Locale,
): { subject: string; paragraphs: string[] } | null {
  const messages = messagesFor(locale);
  const t = messages.staffMails.dailySummary;
  const actions: Record<string, unknown> = messages.admin.audit;
  const actionName = (action: string) => {
    const name = actions[`action_${action.replace('.', '_')}`];
    return typeof name === 'string' ? name : action;
  };
  const { newAccounts, trialsEnding, staffChanges, errors } = facts;
  const news: string[] = [];
  /** The lines of a list, and how many are not in it. */
  const list = (lines: string[], shown: number, total: number) => {
    news.push(...lines.map((line) => `• ${line}`));
    if (total > shown) news.push(`• ${fill(t.more, { count: total - shown })}`);
  };
  const sum = (items: { count: number }[]) => items.reduce((n, i) => n + i.count, 0);

  if (newAccounts && newAccounts.personal + newAccounts.teams > 0) {
    news.push(fill(t.newAccounts, { ...newAccounts, count: newAccounts.personal + newAccounts.teams }));
    if (newAccounts.waiting > 0) news.push(fill(t.waiting, { count: newAccounts.waiting }));
  }
  if (trialsEnding?.first) {
    const date = formatDateTime(new Date(trialsEnding.first), locale, DEFAULT_TIME_ZONE);
    news.push(fill(t.trialsEnding, { count: trialsEnding.count, date }));
  }
  if (staffChanges && staffChanges.count > 0) {
    news.push(fill(t.staffChanges, { count: staffChanges.count }));
    const lines = staffChanges.items.map(({ email, action, count }) =>
      fill(t.item, { name: `${email ?? '-'}: ${actionName(action)}`, count }),
    );
    list(lines, sum(staffChanges.items), staffChanges.count);
  }
  if (errors && errors.count > 0) {
    news.push(fill(t.errors, { count: errors.count }));
    const lines = errors.items.map(({ action, code, count }) =>
      fill(t.item, { name: `${code} (${action})`, count }),
    );
    list(lines, sum(errors.items), errors.count);
  }
  return news.length > 0 ? { subject: t.subject, paragraphs: [t.intro, ...news] } : null;
}
