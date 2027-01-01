import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * DEF-028: an Arabic date from Intl.DateTimeFormat carries right-to-left marks and the Arabic comma; forcing it
 * into `<bdi dir="ltr">` scrambles it ("0408:45 ،2026/12/"). Localized dates use `<bdi>` (automatic direction).
 *
 * `dir="ltr"` is allowed only for content that is never a localized date: codes, names typed in Latin script, key
 * endings, clocks, ISO dates (YYYY-MM-DD) and plain US$ amounts. Every `<bdi dir="ltr">` must be in this list, so a
 * new one (whatever its variable is called) is reviewed here before it can force a date left-to-right.
 */
const ALLOWED_LTR = new Set([
  // CR-035: the address of a connected account and the name of a time zone.
  'components/app-cards.tsx: {card.address}',
  'components/app-cards.tsx: {p.address}',
  'components/app-cards.tsx: {zone}',
  "components/my-day.tsx: {data.calendarFailed.join(', ')}",
  'components/my-day-form.tsx: {first.address}',
  'components/my-day-rows.tsx: {event.address}',
  'components/app-links.tsx: {c.address}',
  'components/cloud-files.tsx: {s.address}',
  'components/ai-connections-manager.tsx: …{c.keyLast4}',
  'components/admin/platform-ai-connections.tsx: …{c.keyLast4}',
  // CR-011 avatar group: the "+n" count of agents not shown (a count, not a date).
  'components/ui/agent-avatar.tsx: +{rest}',
  'components/chat-composer.tsx: @{option.insert}',
  "components/chat-composer.tsx: {t('charCount', { count: length, max: MAX_MESSAGE_CHARS })}",
  'components/default-model-notice.tsx: {defaultModel}',
  'components/meeting-recorder.tsx: 3:00:00',
  'components/meeting-recorder.tsx: {clock(elapsed)}',
  // CR-037: times and time ranges of a recording (clocks, not dates).
  "components/meeting-recording.tsx: {parts[index] ? label(parts[index]) : ''}",
  'components/meeting-recording.tsx: {label(p)}',
  'components/meeting-recording.tsx: {time(row.startSeconds)}',
  'components/meeting-screens.tsx: {clock(meeting.durationSeconds * 1000)}',
  'components/meeting-screens.tsx: {item.dueDate}',
  'components/message-extras.tsx: [{label}]',
  'components/report-screens.tsx: {r.reportDate}',
  // CR-012 Settings → Profile: the e-mail address, always left to right (not a date).
  'components/profile-settings.tsx: {email}',
  'components/ui/popup-menu.tsx: {secondLine}',
  'components/admin/staff-team.tsx: {m.email}',
  'components/admin/account-places.tsx: {place.email}',
  // CR-020 C2b: e-mail addresses of members and invitations.
  'components/invitation-view.tsx: {email}',
  'components/members-panel.tsx: {m.email}',
  'components/members-panel.tsx: {i.email}',
  // CR-017 Settings → turn the authenticator app on: the manual TOTP key (base32, not a date).
  'components/authenticator-settings.tsx: {step.secret}',
  // CR-020 C3 admin portal: the same key, and the masked e-mail address.
  "components/admin/staff-app-setup.tsx: {new URL(factor.otpauthUri).searchParams.get('secret')}",
  'components/admin/staff-setup-flow.tsx: {chunks}',
  'app/[locale]/admin/(portal)/accounts/[accountId]/page.tsx: {m.email}',
  "app/[locale]/admin/(portal)/accounts/page.tsx: {a.ownerEmail ?? '-'}",
  'components/channel-settings.tsx: {code.code}',
  "components/channel-settings.tsx: {link.displayName ?? t('noName')}",
  'components/voice-input.tsx: 5:00',
  'components/voice-input.tsx: {clock}',
  'app/[locale]/(app)/usage/page.tsx: {usd(d.spentMicrosUsd)}',
  'app/[locale]/(app)/usage/page.tsx: {usd(micros)}',
  'app/[locale]/(app)/usage/page.tsx: {w.weekStart}',
  'app/[locale]/(app)/usage/page.tsx: {usd(a.spentMicrosUsd)}',
  'app/[locale]/(app)/usage/page.tsx: {m.modelId}',
  'app/[locale]/(app)/usage/page.tsx: {usd(m.spentMicrosUsd)}',
  'app/[locale]/(app)/usage/page.tsx: {day.date}',
  'app/[locale]/(app)/usage/page.tsx: {usd(day.spentMicrosUsd)}',
  "app/[locale]/(app)/settings/activity/page.tsx: {entry.userAgent ?? '—'}",
]);

const SRC = join(process.cwd(), 'src');

function tsxFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsxFiles(join(dir, e.name)) : e.name.endsWith('.tsx') ? [join(dir, e.name)] : [],
  );
}

function forcedLtr(): string[] {
  return ['components', 'app'].flatMap((root) =>
    tsxFiles(join(SRC, root)).flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/<bdi dir="ltr"[^>]*>([\s\S]*?)<\/bdi>/g)].map(
        (m) => `${relative(SRC, file)}: ${(m[1] ?? '').split(/\s+/).filter(Boolean).join(' ')}`,
      ),
    ),
  );
}

describe('DEF-028 localized dates keep their own direction', () => {
  it('DEF-028 every left-to-right <bdi> is a reviewed non-date (codes, clocks, ISO dates)', () => {
    expect(forcedLtr().filter((entry) => !ALLOWED_LTR.has(entry))).toEqual([]);
  });

  it('DEF-028 the Arabic date format carries right-to-left marks (why dir="ltr" breaks it)', () => {
    const ar = new Intl.DateTimeFormat('ar-SA-u-nu-latn', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'UTC',
    }).format(new Date('2026-12-04T05:45:00Z'));
    expect(ar).toContain('‏');
  });
});
