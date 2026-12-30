import { container } from './container';
import { agentChoices } from './knowledge-page';

/** What the daily report screen needs (US-026, US-027, FR-027). */
export async function reportPageData(accountId: string) {
  const c = container();
  const [page, settings, channels, agents] = await Promise.all([
    c.reports.list(accountId, { limit: 30 }),
    c.settings.get(accountId),
    c.notifications.channelStatus(accountId),
    agentChoices().then((list) => list.filter((a) => a.available)),
  ]);
  const reportSettings = {
    ...settings.dailyReport,
    timeZone: settings.timeZone,
    telegramLinked: channels.telegramLinked,
    teamsLinked: channels.teamsLinked,
  };
  return { reports: page.items, settings: reportSettings, agents };
}
