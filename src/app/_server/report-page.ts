import type { Rows } from '@/lib/rows';

import { container } from './container';
import { agentChoices } from './knowledge-page';

/** What the daily report screen needs (US-026, US-027, US-186). */
export async function reportPageData(accountId: string, { page, rows }: { page: number; rows: Rows }) {
  const c = container();
  const [reports, settings, agents] = await Promise.all([
    c.reports.list(accountId, { page, limit: rows }),
    c.settings.get(accountId),
    agentChoices().then((list) => list.filter((a) => a.available)),
  ]);
  return { initial: reports, rows, agents, timeZone: settings.timeZone };
}

/** FR-027, RULE-193: the tab Settings of Reports. */
export async function reportSettings(accountId: string) {
  const c = container();
  const [settings, channels] = await Promise.all([
    c.settings.get(accountId),
    c.notifications.channelStatus(accountId),
  ]);
  return {
    ...settings.dailyReport,
    language: settings.reportLanguage,
    timeZone: settings.timeZone,
    telegramLinked: channels.telegramLinked,
    teamsLinked: channels.teamsLinked,
  };
}
