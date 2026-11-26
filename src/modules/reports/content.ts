import { messagesFor } from '@/lib/i18n/messages';
import { isoDate, localParts } from '@/lib/time/local';

/**
 * Daily report text (RULE-022) in the report language (RULE-055), as Markdown: summaries per conversation and
 * agent, numbered proposals (≤ 10), stale knowledge, overdue and next-day tasks and reminders, and tracking
 * results since the last report. Western digits and the Gregorian calendar in both languages (RULE-057).
 */
export interface ReportLine {
  title: string;
  at: string | null;
}

export interface ReportResult {
  topic: string;
  status: string;
  errorCode: string | null;
  newItems: number | null;
}

export interface ReportInput {
  language: 'ar' | 'en';
  kind: 'scheduled' | 'on_demand';
  reportDate: string;
  zone: string;
  coversFrom: Date;
  coversTo: Date;
  threads: { title: string; count: number; agents: string[]; bullets: string[] }[];
  /** Why there are no AI summaries although there was chat activity. */
  summaryNote: 'budget' | 'ai' | null;
  proposals: { number: number; text: string; agent: string | null }[];
  overdueTasks: ReportLine[];
  tomorrowTasks: ReportLine[];
  overdueReminders: ReportLine[];
  tomorrowReminders: ReportLine[];
  results: ReportResult[];
  stale: { title: string; validUntil: string }[];
  /** RULE-058: disclaimers of the Legal, Finance and HR agents whose answers are summarised. */
  disclaimers: string[];
}

type Texts = ReturnType<typeof messagesFor>['reportText'];

export function fill(text: string, params: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/gu, (m, k: string) => (params[k] === undefined ? m : String(params[k])));
}

const pad = (n: number) => String(n).padStart(2, '0');

export function localTime(instant: Date, zone: string): string {
  const p = localParts(instant, zone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

export function localStamp(instant: Date, zone: string): string {
  return `${isoDate(localParts(instant, zone))} ${localTime(instant, zone)}`;
}

function at(line: ReportLine, zone: string): string {
  return line.at ? ` (${localStamp(new Date(line.at), zone)})` : '';
}

function reason(t: Texts, code: string | null): string {
  return (t as Record<string, string>)[`reason_${code ?? 'INTERNAL_ERROR'}`] ?? t.reason_INTERNAL_ERROR;
}

function resultLine(t: Texts, r: ReportResult): string {
  if (r.status === 'succeeded') {
    return (r.newItems ?? 0) > 0
      ? fill(t.resultNew, { topic: r.topic, count: r.newItems ?? 0 })
      : fill(t.resultNone, { topic: r.topic });
  }
  if (r.status === 'skipped')
    return fill(t.resultSkipped, { topic: r.topic, reason: reason(t, r.errorCode) });
  return fill(t.resultFailed, { topic: r.topic, reason: reason(t, r.errorCode) });
}

/** True when there is anything at all to report (RULE-023); stale knowledge alone does not make a report. */
export function hasContent(
  input: Pick<
    ReportInput,
    'threads' | 'overdueTasks' | 'tomorrowTasks' | 'overdueReminders' | 'tomorrowReminders' | 'results'
  >,
): boolean {
  return (
    input.threads.length > 0 ||
    input.overdueTasks.length > 0 ||
    input.tomorrowTasks.length > 0 ||
    input.overdueReminders.length > 0 ||
    input.tomorrowReminders.length > 0 ||
    input.results.length > 0
  );
}

export function renderReport(input: ReportInput): string {
  const t = messagesFor(input.language).reportText;
  const { zone } = input;
  const out: string[] = [];
  out.push(
    `# ${
      input.kind === 'scheduled'
        ? fill(t.titleScheduled, { date: input.reportDate })
        : fill(t.titleOnDemand, { date: input.reportDate, time: localTime(input.coversTo, zone) })
    }`,
  );
  out.push(
    fill(t.period, { from: localStamp(input.coversFrom, zone), to: localStamp(input.coversTo, zone), zone }),
  );

  if (!hasContent(input)) {
    out.push('', fill(t.nothing, { time: localStamp(input.coversFrom, zone) }));
    return out.join('\n');
  }

  out.push('', `## ${t.conversations}`);
  if (input.threads.length === 0) out.push(t.noChat);
  if (input.summaryNote) out.push(input.summaryNote === 'budget' ? t.noSummaryBudget : t.noSummaryAi);
  for (const th of input.threads) {
    out.push(
      `- **${th.title || t.untitled}** — ${fill(t.threadLine, {
        count: th.count,
        agents: th.agents.length > 0 ? th.agents.join(', ') : '—',
      })}`,
    );
    for (const b of th.bullets) out.push(`  - ${b}`);
  }

  if (input.proposals.length > 0) {
    out.push('', `## ${t.proposals}`, t.proposalsHint);
    for (const p of input.proposals) {
      const scope = p.agent ? fill(t.scopeAgent, { agent: p.agent }) : t.scopeShared;
      out.push(`${p.number}. ${p.text} (${scope})`);
    }
  }

  const section = (title: string, lines: ReportLine[], mark = '') => {
    if (lines.length === 0) return;
    out.push('', `## ${title}`);
    for (const l of lines) out.push(`- ${l.title}${at(l, zone)}${mark}`);
  };
  section(t.overdueTasks, input.overdueTasks, ` — ${t.overdueMark}`);
  section(t.tomorrowTasks, input.tomorrowTasks);
  section(t.overdueReminders, input.overdueReminders);
  section(t.tomorrowReminders, input.tomorrowReminders);

  if (input.results.length > 0) {
    out.push('', `## ${t.results}`);
    for (const r of input.results) out.push(`- ${resultLine(t, r)}`);
  }
  if (input.stale.length > 0) {
    out.push('', `## ${t.stale}`);
    for (const s of input.stale) out.push(`- ${fill(t.staleLine, { title: s.title, date: s.validUntil })}`);
  }
  if (input.disclaimers.length > 0) out.push('', ...input.disclaimers);
  return out.join('\n');
}

/** One line for the notification body (in-app; e-mail carries only the title and a link, ADR-011). */
export function summaryLine(input: ReportInput): string {
  const t = messagesFor(input.language).reportText;
  if (!hasContent(input)) return fill(t.nothing, { time: localStamp(input.coversFrom, input.zone) });
  const parts: string[] = [];
  parts.push(
    input.threads.length > 0 ? fill(t.summaryConversations, { count: input.threads.length }) : t.summaryQuiet,
  );
  if (input.proposals.length > 0) parts.push(fill(t.summaryProposals, { count: input.proposals.length }));
  const overdue = input.overdueTasks.length + input.overdueReminders.length;
  if (overdue > 0) parts.push(fill(t.summaryOverdue, { count: overdue }));
  const tomorrow = input.tomorrowTasks.length + input.tomorrowReminders.length;
  if (tomorrow > 0) parts.push(fill(t.summaryTomorrow, { count: tomorrow }));
  if (input.results.length > 0) parts.push(fill(t.summaryResults, { count: input.results.length }));
  return parts.join(' · ');
}
