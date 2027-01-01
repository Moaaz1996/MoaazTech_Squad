import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { wavBytes } from '../support/audio';
import { zonedToUtc } from '../../src/lib/time/local';
import { E2E } from './support/config';
import { confirmWithApp, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * Slice 6 Coordinator against the fake stack: reminders with the confirmation card (US-033), tasks and Today
 * (US-034), notes (US-032), voice input with Chromium's fake microphone (US-018), meetings recorded in the
 * browser and uploaded (US-035..US-038) with a fake speech service and fake models; jobs run on signed ticks.
 */
test.describe.configure({ mode: 'serial' });

let context: BrowserContext;
let page: Page;

test.beforeAll(async ({ browser }) => {
  context = await signedInContext(browser);
  page = await context.newPage();
});
test.afterAll(async () => {
  await context.close();
});

/** Same-origin API call from the page, as the screens make them. */
async function apiCall(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  await page.waitForLoadState('networkidle');
  return page.evaluate(
    async ({ method, path, body }) => {
      const res = await fetch(`/api/v1${path}`, {
        method,
        headers: {
          'x-account-id':
            document.querySelector('meta[name="msq-account-id"]')?.getAttribute('content') ?? '',
          'x-requested-with': 'msq',
          'idempotency-key': crypto.randomUUID(),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: res.status, json: res.status === 204 ? null : await res.json() };
    },
    { method, path, body },
  );
}

test('US-018 setup: a Groq speech connection (backup) is added in AI settings', async () => {
  await page.goto('/en/settings/ai');
  await page.locator('select[name=purpose]').selectOption('speech');
  await page.locator('select[name=role]').selectOption('backup');
  await page.locator('select[name=provider]').selectOption('groq');
  await page.locator('input[name=apiKey]').fill('sk-valid-speech-e2e-a9F2');
  await page.getByRole('button', { name: en.aiSettings.add }).click();
  // RULE-012: the Groq data-transfer notice comes first (unless it was acknowledged before), then re-auth.
  const notice = page.getByRole('dialog', { name: en.aiSettings.noticeTitle });
  const reauthDialog = page.getByRole('dialog', { name: en.aiSettings.reauthTitle });
  await expect(notice.or(reauthDialog)).toBeVisible();
  if (await notice.isVisible())
    await notice.getByRole('button', { name: en.aiSettings.noticeAccept }).click();
  const reauth = page.getByRole('dialog', { name: en.aiSettings.reauthTitle });
  await expect(reauth).toBeVisible();
  await reauth.locator('input[name=password]').fill(E2E.ownerPassword);
  await confirmWithApp(reauth, page); // ENH-002: submits itself
  await expect(page.getByRole('status')).toHaveText(en.aiSettings.saved);
  await expect(page.getByTestId('connection-list')).toContainText('Groq');
});

test('US-033 TC-105/TC-106 a reminder is saved only after the confirmation card; "at 5" asks', async () => {
  await page.goto('/en/coordinator/reminders');
  await page.getByTestId('reminder-input').fill('remind me at 5 to send the report');
  await page.getByRole('button', { name: en.coordinator.reminderCheck }).click();
  const card = page.getByTestId('reminder-confirm');
  await expect(card).toContainText(en.coordinator.ambiguousQuestion);
  await expect(card.getByTestId('reminder-interpretation')).toContainText('(Asia/Riyadh)?');
  await card.getByRole('button', { name: en.coordinator.cancel }).click();
  await expect(page.getByTestId('reminder-list')).toHaveCount(0);

  await page.getByTestId('reminder-input').fill('remind me tomorrow at 09:00 to call the bank');
  await page.getByRole('button', { name: en.coordinator.reminderCheck }).click();
  await expect(card.getByTestId('reminder-interpretation')).toHaveText('Tomorrow 09:00 (Asia/Riyadh)');
  await expect(card.locator('input').first()).toHaveValue('call the bank');
  await card.getByRole('checkbox', { name: en.coordinator.notice_15 }).check();
  await card.getByTestId('reminder-save').click();
  await expect(page.getByRole('status')).toHaveText(en.coordinator.reminderSaved);
  await expect(page.getByTestId('reminder-list')).toContainText('call the bank');
  await expect(page.getByTestId('reminder-list')).toContainText(en.coordinator.status_scheduled);

  await page.getByTestId('reminder-input').fill('remind me yesterday at 17:00 to call');
  await page.getByRole('button', { name: en.coordinator.reminderCheck }).click();
  await expect(page.getByTestId('reminder-in-past')).toHaveText(en.coordinator.inPast);
  await expect(card.getByTestId('reminder-save')).toBeDisabled();
  await expectNoSeriousA11yViolations(page);
});

test('US-034 TC-111/TC-113 tasks with defaults; Today lists tasks and reminders by time', async () => {
  await page.goto('/en/coordinator/tasks');
  await page.getByTestId('task-add').click();
  await expect(page.getByRole('alert').filter({ hasText: en.coordinator.titleRequired })).toBeVisible();
  await page.getByTestId('task-title').fill('Prepare BRD');
  await page.getByTestId('task-add').click();
  const list = page.getByTestId('task-list');
  await expect(list).toContainText('Prepare BRD');
  await expect(list.locator('li').filter({ hasText: 'Prepare BRD' })).toContainText(
    en.coordinator.priority_medium,
  );

  // Two tasks early today (overdue now) and a reminder later today, in the owner's zone.
  const agenda = (await apiCall('GET', '/agenda/today')).json as { date: string; timeZone: string };
  const [y, m, d] = agenda.date.split('-').map(Number);
  const at = (hour: number, minute: number) =>
    zonedToUtc({ year: y!, month: m!, day: d!, hour, minute }, agenda.timeZone).toISOString();
  // Both already due today, whatever the time of day (just after midnight they sit at the start of the day).
  const dayStart = Date.parse(at(0, 0));
  const first = new Date(Math.max(dayStart, Date.now() - 20 * 60_000)).toISOString();
  const second = new Date(Math.max(dayStart + 30_000, Date.now() - 10 * 60_000)).toISOString();
  expect((await apiCall('POST', '/tasks', { title: 'Second task', dueAt: second })).status).toBe(201);
  expect((await apiCall('POST', '/tasks', { title: 'First task', dueAt: first })).status).toBe(201);
  const later = new Date(Date.now() + 3 * 60_000);
  const sameDay = later.toISOString() < at(23, 59);
  if (sameDay) {
    expect(
      (await apiCall('POST', '/reminders', { text: 'Later reminder', dueAt: later.toISOString() })).status,
    ).toBe(201);
  }
  await page.goto('/en/coordinator');
  const items = page.getByTestId('agenda').locator('li');
  const titles = await items.allTextContents();
  const order = ['First task', 'Second task', ...(sameDay ? ['Later reminder'] : [])].map((title) =>
    titles.findIndex((text) => text.includes(title)),
  );
  expect(order.every((i) => i >= 0)).toBe(true);
  expect([...order].sort((a, b) => a - b)).toEqual(order);
  await expect(items.filter({ hasText: 'First task' })).toContainText(en.coordinator.overdue);
  await expectNoSeriousA11yViolations(page);
});

test('US-032 TC-104 a note is found by search and moved to the Trash', async () => {
  await page.goto('/en/coordinator/notes');
  await page.getByTestId('note-body').fill('call supplier about invoice 552');
  await page.getByTestId('note-add').click();
  await expect(page.getByTestId('note-list').locator('li')).toHaveCount(1);
  await page.getByTestId('note-body').fill('unrelated thought');
  await page.getByTestId('note-add').click();
  await expect(page.getByTestId('note-list').locator('li')).toHaveCount(2);
  await page.getByTestId('note-search').fill('invoice');
  await page.getByRole('button', { name: en.coordinator.search, exact: true }).click();
  const list = page.getByTestId('note-list').locator('li');
  await expect(list).toHaveCount(1);
  await list.getByRole('button', { name: en.coordinator.delete }).click();
  await expect(page.getByRole('status')).toHaveText(en.coordinator.noteTrashed);
  const trash = (await apiCall('GET', '/trash')).json as { items: { type: string; title: string }[] };
  expect(trash.items.some((i) => i.type === 'note' && i.title.includes('invoice 552'))).toBe(true);
});

test('US-018 TC-054 the mic fills the composer with an editable transcript; nothing is sent', async () => {
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  let sent = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && /\/messages$/.test(new URL(r.url()).pathname)) sent += 1;
  });
  await page.getByTestId('mic').click();
  await expect(page.getByTestId('mic-stop')).toBeVisible();
  await page.waitForTimeout(1_500);
  await page.getByTestId('mic-stop').click();
  const box = page.getByTestId('composer');
  // CR-015: the English app dictates in English first (RULE-083), so the fake service answers in English.
  await expect(box).toHaveValue(/budget/);
  await expect(page.getByText(en.coordinator.voiceCheckHint)).toBeVisible();
  await box.fill(`${await box.inputValue()} (edited)`);
  expect(sent).toBe(0);
});

/** DEF-035: dictate once with Chromium's fake microphone and return what landed in the box. */
async function dictate(prefix = ''): Promise<string> {
  const box = page.getByTestId('composer');
  if (prefix) await box.fill(prefix);
  const before = await box.inputValue();
  await page.getByTestId('mic').click();
  await expect(page.getByTestId('mic-stop')).toBeVisible();
  await page.waitForTimeout(1_200);
  await page.getByTestId('mic-stop').click();
  await expect(box).not.toHaveValue(before);
  return box.inputValue();
}

async function freshThread(): Promise<void> {
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
}

test('US-018 TC-054 DEF-035 after a direct send the next dictation shows only the new text', async () => {
  await freshThread();
  const first = await dictate('@BA ');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('owner-message')).toHaveCount(1);
  await expect(page.getByTestId('composer')).toHaveValue('');
  const second = await dictate();
  expect(second).not.toContain('@BA');
  expect(second.trim()).toBe(first.replace('@BA', '').trim());
});

test('US-018 TC-054 DEF-035 after the agent picker send the box is empty and the next dictation is clean', async () => {
  await freshThread();
  const first = await dictate();
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: en.chat.pickerTitle });
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('composer')).toHaveValue(first); // not sent yet: text stays
  await dialog.getByLabel('UX').check();
  await dialog.getByRole('button', { name: en.chat.pickerSend }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('owner-message')).toHaveCount(1);
  await expect(page.getByTestId('composer')).toHaveValue('');
  expect((await dictate()).trim()).toBe(first.trim());
});

test('US-018 TC-054 DEF-035 after the "send to N agents" dialog the box is empty; Cancel keeps the text', async () => {
  await freshThread();
  const first = await dictate('@team ');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('8 agents will reply');
  await dialog.getByRole('button', { name: en.chat.cancel }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('composer')).toHaveValue(first);
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(dialog).toContainText('8 agents will reply');
  await dialog.getByRole('button', { name: en.chat.confirmContinue }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('owner-message')).toHaveCount(1);
  await expect(page.getByTestId('composer')).toHaveValue('');
  expect((await dictate()).trim()).toBe(first.replace('@team', '').trim());
});

test('US-018 TC-057 a blocked microphone explains how to allow it; typing still works (EC-026)', async ({
  browser,
}) => {
  const denied = await signedInContext(browser);
  await denied.addInitScript(() => {
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
    });
  });
  const p = await denied.newPage();
  await p.goto('/en/chat');
  await p.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await p.getByTestId('mic').click();
  await expect(p.getByTestId('mic-error')).toHaveText(en.voice.error_denied);
  await p.getByTestId('composer').fill('typing still works');
  await expect(p.getByTestId('composer')).toHaveValue('typing still works');
  await denied.close();
});

test('US-033 "@Coordinator remind me …" in chat shows the card; Save creates the reminder', async () => {
  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await page.getByTestId('composer').fill('@Coordinator remind me tomorrow at 10:00 to renew the passport');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  const card = page.getByTestId('reminder-confirm');
  await expect(card.getByTestId('reminder-interpretation')).toHaveText('Tomorrow 10:00 (Asia/Riyadh)');
  await card.getByTestId('reminder-save').click();
  await expect(page.getByRole('status')).toHaveText(en.coordinator.reminderSaved);
  await expect(page.getByTestId('composer')).toHaveValue('');
  await expect(page.getByTestId('agent-message')).toHaveCount(0);
});

test('US-035 TC-114/TC-115 Record stays disabled until consent; a browser recording becomes minutes', async () => {
  await page.goto('/en/meetings');
  const record = page.getByTestId('record');
  await expect(record).toBeDisabled();
  await expect(page.getByText(en.meetings.consentRequired)).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('consent').first().check();
  await expect(record).toBeEnabled();
  await record.click();
  await expect(page.getByTestId('recording-time')).toBeVisible();
  await page.getByTestId('pause').click();
  await page.getByTestId('pause').click();
  await page.waitForTimeout(2_000);
  await page.getByTestId('stop-recording').click();
  await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('meeting-status')).toContainText(en.meetings.status_ready, {
    timeout: 30_000,
  });
  await expect(page.getByTestId('meeting-summary')).not.toBeEmpty();
  await expect(page.getByTestId('transcript')).toContainText('الميزانية');
  const mom = page.getByTestId('mom');
  await expect(mom).toContainText(en.meetings.mom_draft);
  await expect(mom.getByLabel(en.meetings.momTitle)).toHaveValue('Budget review');
  // US-037 TC-122: an action item becomes a task; TC-121: the MoM is saved.
  await mom.getByRole('checkbox', { name: 'Select action item 1' }).check();
  await page.getByTestId('create-tasks').click();
  await expect(page.getByRole('status').filter({ hasText: '1 task created.' })).toBeVisible();
  await page.getByTestId('save-mom').click();
  await expect(page.getByRole('status').filter({ hasText: en.meetings.momSaved })).toBeVisible();
  await expect(mom).toContainText(en.meetings.mom_saved);
  await expectNoSeriousA11yViolations(page);
});

test('US-038 TC-123 an uploaded recording with consent is transcribed and summarised', async () => {
  await page.goto('/en/meetings');
  await expect(page.getByTestId('meetings-trash')).toHaveAttribute('href', '/en/trash');
  await page.getByTestId('meeting-file').setInputFiles({
    name: 'board-call.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(wavBytes(6)),
  });
  const upload = page.getByTestId('upload-meeting');
  await expect(upload).toBeDisabled();
  await page.getByTestId('consent').nth(1).check();
  await upload.click();
  await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('meeting-status')).toContainText(en.meetings.status_ready, {
    timeout: 30_000,
  });
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('board-call');
});

/**
 * CR-037: a test double of the browser's share dialog, because a headless browser has no tab sound to share. The recorder, the mixing, the
 * uploads and the player are the real ones.
 */
async function shareDialog(answer: 'sound' | 'noSound' | 'cancel') {
  await page.evaluate((kind) => {
    navigator.mediaDevices.getDisplayMedia = async () => {
      if (kind === 'cancel') throw new DOMException('no', 'NotAllowedError');
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 180;
      const ink = canvas.getContext('2d');
      let n = 0;
      setInterval(() => {
        if (!ink) return;
        ink.fillStyle = `hsl(${(n += 20) % 360} 80% 50%)`;
        ink.fillRect(0, 0, 320, 180);
      }, 100);
      const stream = canvas.captureStream(10);
      if (kind === 'sound') {
        const audio = new AudioContext();
        const tone = audio.createOscillator();
        const out = audio.createMediaStreamDestination();
        tone.connect(out);
        tone.start();
        stream.addTrack(out.stream.getAudioTracks()[0] as MediaStreamTrack);
      }
      (window as unknown as { shared: MediaStream }).shared = stream;
      return stream;
    };
  }, answer);
}

test('US-173 TC-576/TC-577 the rules stand before the start; without sound or sharing nothing starts (EC-357)', async () => {
  await page.goto('/en/meetings');
  await expect(page.getByTestId('place-room')).toBeChecked();
  await expect(page.getByTestId('online-rules')).toHaveCount(0);
  await page.getByTestId('place-online').check();
  const rules = page.getByTestId('online-rules');
  for (const rule of ['agree', 'browser', 'sound', 'screen', 'open', 'limits'] as const)
    await expect(rules).toContainText(en.meetings[`rule_${rule}`]);
  await expect(page.getByTestId('with-video')).not.toBeChecked();
  await expect(page.getByTestId('record')).toBeDisabled();
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('consent').first().check();
  const started: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/v1/meetings')) started.push(r.url());
  });
  await shareDialog('noSound');
  await page.getByTestId('record').click();
  await expect(page.getByTestId('recorder-error')).toHaveText(en.meetings.capture_noSound);
  await shareDialog('cancel');
  await page.getByTestId('record').click();
  await expect(page.getByTestId('recorder-error')).toHaveText(en.meetings.capture_cancelled);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
  });
  await shareDialog('sound');
  await page.getByTestId('record').click(); // EC-361
  await expect(page.getByTestId('recorder-error')).toHaveText(en.meetings.capture_noMicrophone);
  await expect(page.getByTestId('recording-time')).toHaveCount(0);
  expect(started).toEqual([]);
});

test('US-173 TC-577/EC-359 a browser that cannot do it closes "Online meeting" and keeps the rest', async () => {
  const other = await context.newPage();
  await other.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => undefined }),
  );
  await other.goto('/en/meetings');
  await expect(other.getByTestId('online-closed')).toHaveText(en.meetings.onlineClosed);
  await expect(other.getByTestId('place-online')).toBeDisabled();
  await other.getByTestId('consent').first().check();
  await expect(other.getByTestId('record')).toBeEnabled();
  await other.close();
});

test('US-173/US-174/US-175 an online meeting with video: sharing ends, it is saved, and plays beside its transcript', async () => {
  await page.goto('/en/meetings');
  await page.getByTestId('place-online').check();
  await page.getByTestId('with-video').check();
  await page.getByTestId('consent').first().check();
  await shareDialog('sound');
  await page.getByTestId('record').click();
  await expect(page.getByTestId('recording-time')).toContainText('0:00:02', { timeout: 15_000 });
  // EC-358: "Stop sharing" of the browser. Our own stop() fires no event, so the test sends it.
  await page.evaluate(() => {
    const track = (window as unknown as { shared: MediaStream }).shared.getVideoTracks()[0];
    track?.stop();
    track?.dispatchEvent(new Event('ended'));
  });
  await expect(page).toHaveURL(/\/meetings\/[0-9a-f-]{36}$/);
  await expect(page.getByTestId('meeting-status')).toContainText(en.meetings.status_ready, {
    timeout: 30_000,
  });
  const player = page.getByTestId('recording-player');
  await expect(player).toHaveJSProperty('tagName', 'VIDEO');
  await page.getByTestId('play-from').click();
  await expect
    .poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime > 0.3 && v.videoWidth === 320))
    .toBe(true);
  await page.getByRole('button', { name: en.meetings.kind_audio }).click();
  await expect(player).toHaveJSProperty('tagName', 'AUDIO');
  await page.getByTestId('play-from').click();
  await expect.poll(() => player.evaluate((v: HTMLAudioElement) => v.currentTime)).toBeGreaterThan(0.3);
  const saved = page.waitForEvent('download');
  await page.getByTestId('download-transcript').click();
  expect((await saved).suggestedFilename()).toBe('Budget review.txt');

  // US-180 (RULE-184): a row for each time; pressing one plays from there and marks it. This recording is short, so the times are 0 and 1.
  await page.route('**/recording', async (route) => {
    const res = await route.fetch();
    const body = (await res.json()) as { parts: Record<string, unknown>[] };
    const lines = [
      { startSeconds: 0, text: 'The budget first.' },
      { startSeconds: 1, text: '' },
    ];
    await route.fulfill({
      response: res,
      json: { ...body, parts: body.parts.map((p) => ({ ...p, lines })) },
    });
  });
  await page.reload();
  const transcript = page.getByTestId('transcript');
  await expect(transcript).toContainText('The budget first.');
  await expect(transcript).toContainText(en.meetings.noSpeechPart);
  await page.getByRole('button', { name: 'Play from 0:00:01' }).click();
  await expect.poll(() => player.evaluate((v: HTMLMediaElement) => v.currentTime)).toBeGreaterThan(1);
  await expect(transcript.locator('[aria-current="true"]')).toContainText('0:00:01');
  await page.unroute('**/recording');
  await expect(page.getByTestId('download-recording')).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test('US-178 names from the screen: a picture goes to the server after 10 seconds, and the names are shown', async () => {
  const pictures: { type: string; head: number[]; bytes: number }[] = [];
  await page.route('**/api/v1/meetings/*/people', async (route) => {
    const body = route.request().postDataBuffer() ?? Buffer.alloc(0);
    pictures.push({
      type: route.request().headers()['content-type'] ?? '',
      head: [...body.subarray(0, 3)],
      bytes: body.byteLength,
    });
    await route.fulfill({ json: { people: ['Omar Said', 'Lina'], problem: null, more: true } });
  });
  await page.goto('/en/meetings');
  await page.getByTestId('place-online').check();
  await expect(page.getByTestId('online-rules')).toContainText(en.meetings.rule_people);
  await page.getByTestId('consent').first().check();
  await shareDialog('sound');
  // DEF-060: two fast clicks are one meeting. DEF-058: a part is sent again when the connection was away for a moment.
  let begun = 0;
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/api/v1/meetings')) begun += 1;
  });
  let tries = 0;
  await page.route('**/chunks/upload-url', (route) =>
    (tries += 1) === 1 ? route.abort() : route.fallback(),
  );
  let ends = 0;
  await page.route('**/finish', (route) =>
    (ends += 1) === 1
      ? route.fulfill({ status: 503, json: { code: 'SERVICE_UNAVAILABLE' } })
      : ends === 2
        ? route.fulfill({ status: 409, json: { code: 'CONFLICT' } })
        : route.fallback(),
  );
  await page.getByTestId('record').dblclick();
  await expect(page.getByTestId('people-found')).toContainText('Omar Said, Lina', { timeout: 20_000 });
  expect(pictures).toEqual([{ type: 'image/jpeg', head: [0xff, 0xd8, 0xff], bytes: expect.any(Number) }]);
  expect(pictures[0]?.bytes).toBeGreaterThan(500);
  await page.getByTestId('stop-recording').click();
  await expect(page.getByTestId('meeting-status')).toContainText(en.meetings.status_ready, {
    timeout: 30_000,
  });
  await page.unroute('**/api/v1/meetings/*/people');
  await page.unroute('**/chunks/upload-url');
  await page.unroute('**/finish');
  expect({ begun, tries, ends }).toEqual({ begun: 1, tries: 2, ends: 3 });
});

test('DEF-060 opening another page of the app ends the recording and saves it', async () => {
  await page.goto('/en/meetings');
  await page.getByTestId('place-online').check();
  await page.getByTestId('consent').first().check();
  await shareDialog('sound');
  await page.getByTestId('record').click();
  await expect(page.getByTestId('recording-time')).toContainText('0:00:02', { timeout: 15_000 });
  const finished = page.waitForResponse((r) => r.url().endsWith('/finish') && r.status() === 202);
  await page.getByRole('link', { name: en.trash.title }).first().click();
  const id = /meetings\/([^/]+)\/finish$/.exec((await finished).url())?.[1];
  await expect(page).toHaveURL(/\/trash$/);
  expect(
    await page.evaluate(() =>
      (window as unknown as { shared: MediaStream }).shared.getTracks().map((track) => track.readyState),
    ),
  ).toEqual(['ended', 'ended']);
  await page.goto(`/en/meetings/${id}`);
  await expect(page.getByTestId('meeting-status')).toContainText(en.meetings.status_ready, {
    timeout: 30_000,
  });
  await expect(page.getByTestId('recording-player')).toBeVisible();
});

test('US-050 Coordinator and meetings in Arabic (RTL), axe clean', async () => {
  await page.goto('/ar/coordinator/reminders');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: ar.coordinator.remindersTitle })).toBeVisible();
  await page.getByTestId('reminder-input').fill('ذكرني غدا الساعة 9 صباحا بالاتصال بالبنك');
  await page.getByRole('button', { name: ar.coordinator.reminderCheck }).click();
  await expect(page.getByTestId('reminder-interpretation')).toHaveText('غدًا 09:00 (Asia/Riyadh)');
  await expectNoSeriousA11yViolations(page);
  await page.goto('/ar/meetings');
  await expect(page.getByTestId('record')).toBeDisabled();
  await expectNoSeriousA11yViolations(page);
});
