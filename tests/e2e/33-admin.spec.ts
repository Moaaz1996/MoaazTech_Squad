import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { totp } from '../support/totp';
import { adminOrigin, E2E, upstreamOrigin } from './support/config';
import {
  addEntry,
  dayEntry,
  emailedCode,
  expectNoSeriousA11yViolations,
  fakeTurnstile,
  resetEmailCodes,
  confirmWithApp,
  signedInContext,
} from './support/helpers';

/**
 * CR-020 C3 (US-114, US-128, US-130, US-133; RULE-120, RULE-132..RULE-134, RULE-136): the admin portal on its own host. The
 * platform owner sets up his sign-in from the one-time link, sees a new customer who waits, activates and deactivates the
 * account, and makes new backup codes. The customer is new; the shared owner is not touched.
 */
test.describe.configure({ mode: 'serial' });

const PASSWORD = ['E2e', '-', 'Portal', '7', 'Pass'].join('');
const CUSTOMER_PASSWORD = ['E2e', '-', 'Noura', '7', 'Pass'].join('');
/** W-C3b (SEC-066): a name that would run a script if a staff page did not show it as plain text. */
const ORGANIZATION = 'مؤسسة نورة <img src=x onerror=window.pwned=1>';
const CUSTOMER = 'noura.e2e@example.test';
let staff: Page;
let customer: Page;
let secret = '';
let backupCodes: string[] = [];
let freshCodes: string[] = [];

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);

const portal = async (browser: Browser, locale = 'en-GB') =>
  (await browser.newContext({ baseURL: adminOrigin, locale })).newPage();

async function auditActions(): Promise<string[]> {
  const res = await staff.request.get(`${upstreamOrigin}/__test/staff-audit`);
  return ((await res.json()) as { actions: string[] }).actions;
}
const views = async () => (await auditActions()).filter((a) => a === 'account.view').length;

/** The person's own menu at the bottom of the side menu. */
async function personMenu(): Promise<Locator> {
  await staff.getByTestId('profile-button').click();
  return staff.getByRole('menu', { name: en.profileMenu.label });
}
const signOut = async () =>
  (await personMenu()).getByRole('menuitem', { name: en.admin.nav.signOut }).click();
const openItem = (name: string) =>
  staff
    .getByRole('navigation', { name: en.admin.nav.label })
    .getByRole('link', { name, exact: true })
    .click();

async function password(page: Page, value = PASSWORD): Promise<void> {
  const form = page.getByTestId('staff-password-step');
  await form.locator('input[name=email]').fill(E2E.platformOwnerEmail);
  await form.locator('input[name=password]').fill(value);
  await form.locator('button[type=submit]').click();
}

/** `now` is the state text of the refreshed page: after it the app is quiet, so a test query cannot cross one of its own. */
async function changeState(action: string, reason: string, now: string): Promise<void> {
  const actions = staff.getByTestId('account-actions');
  await actions.getByRole('button', { name: action, exact: true }).click();
  const dialog = staff.getByTestId('account-state-dialog');
  await dialog.locator('textarea[name=reason]').fill(reason);
  await staff.getByTestId('account-state-confirm').click();
  await expect(dialog).toBeHidden();
  await expect(actions).toContainText(now);
}

test.beforeAll(async ({ browser }) => {
  staff = await portal(browser);
  customer = await (await browser.newContext()).newPage();
  await fakeTurnstile(customer);
});
test.afterAll(async () => {
  await staff.context().close();
  await customer.context().close();
});

test('US-128 TC-474 each host serves its own pages only; the bare admin address opens the sign-in', async () => {
  for (const path of ['/en/admin', '/en/admin/sign-in', '/en/setup/x', '/api/v1/admin/auth/session'])
    expect((await customer.request.get(path)).status(), path).toBe(404);
  for (const path of ['/en/sign-in', '/en/sign-up', '/en/settings', '/api/v1/me'])
    expect((await staff.request.get(`${adminOrigin}${path}`)).status(), path).toBe(404);
  await staff.goto('/');
  await expect(staff).toHaveURL(`${adminOrigin}/en/admin/sign-in`);
  await expect(staff.getByRole('heading', { name: en.admin.signIn.title })).toBeVisible();
  await expectNoSeriousA11yViolations(staff);
});

test('US-130 TC-477 RULE-134 the one-time link: password, code by e-mail, app, backup codes', async () => {
  await staff.goto('/en/setup/not-a-real-link');
  await expect(staff.getByTestId('staff-setup-invalid')).toContainText(en.admin.setup.linkOver);

  await resetEmailCodes(staff);
  const res = await staff.request.post(`${upstreamOrigin}/__test/staff-link`);
  const { path } = (await res.json()) as { path: string };
  await staff.goto(`/en${path}`);
  const form = staff.getByTestId('staff-setup-password');
  await form.locator('input[name=newPassword]').fill(PASSWORD);
  await form.locator('input[name=confirmPassword]').fill(PASSWORD);
  await expectNoSeriousA11yViolations(staff);
  await form.locator('button[type=submit]').click();
  const step = staff.getByTestId('staff-setup-code');
  await expect(step).toContainText('e***@e***.test');
  await step.locator('input[name=otp]').fill(await emailedCode(staff));

  await expect(staff).toHaveURL(/\/en\/admin\/enrol-app$/);
  await staff.goto('/en/admin'); // nothing opens before the app is set up
  await expect(staff).toHaveURL(/\/en\/admin\/enrol-app$/);
  await staff.getByTestId('staff-app-start').click();
  secret = (await staff.getByTestId('staff-totp-secret').innerText()).trim();
  await expect(staff.getByAltText(en.admin.app.qrAlt)).toBeVisible();
  await expectNoSeriousA11yViolations(staff);
  await staff.getByTestId('staff-app-enrol').locator('input[name=otp]').fill(totp(secret, new Date()));
  await expect(staff.getByTestId('backup-code')).toHaveCount(10);
  backupCodes = await staff.getByTestId('backup-code').allInnerTexts();
  await expectNoSeriousA11yViolations(staff);
  await staff.getByTestId('backup-codes-saved').click();
  await expect(staff).toHaveURL(/\/en\/admin$/);
  await expect(staff.getByTestId('staff-email')).toHaveText(E2E.platformOwnerEmail);

  await staff.goto(`/en${path}`); // the link worked once
  await expect(staff.getByTestId('staff-setup-invalid')).toBeVisible();
});

test('US-128 TC-472 TC-480 sign out and in again: wrong password, then password and app code', async () => {
  await staff.goto('/en/admin');
  await signOut();
  await expect(staff).toHaveURL(/\/en\/admin\/sign-in$/);
  await password(staff, `${PASSWORD}x`);
  const wrong = await staff.getByTestId('staff-password-step').getByRole('alert').innerText();
  await staff.getByTestId('staff-password-step').locator('input[name=email]').fill('nobody@example.test');
  await staff.getByTestId('staff-password-step').locator('button[type=submit]').click();
  await expect(staff.getByTestId('staff-password-step').getByRole('alert')).toHaveText(wrong);
  await password(staff);
  // Each code works once, so this is the next one (one step of clock difference is allowed).
  await staff
    .getByTestId('staff-code-step')
    .locator('input[name=otp]')
    .fill(totp(secret, new Date(), 1));
  await expect(staff).toHaveURL(/\/en\/admin$/);
});

test('US-127 TC-500 the platform owner turns the automatic trial off, with a reason', async () => {
  await openItem(en.admin.nav.settings);
  const form = staff.getByTestId('platform-settings');
  const start = form.getByRole('switch', { name: en.admin.settings.start });
  await expect(start).toBeChecked();
  await expect(staff.getByRole('link', { name: en.admin.nav.settings })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expectNoSeriousA11yViolations(staff);
  await start.uncheck();
  await form.getByRole('button', { name: en.admin.settings.save }).click(); // the browser asks for the reason
  await expect(form.getByText(en.admin.settings.saved)).toHaveCount(0);
  await form.getByLabel(en.admin.settings.reason).fill('Check every new customer first');
  await form.getByRole('button', { name: en.admin.settings.save }).click();
  await expect(form.getByText(en.admin.settings.saved)).toBeVisible();
  expect((await auditActions()).filter((a) => a === 'setting.change')).toHaveLength(1);
});

test('US-127 SEC-079 the platform owner sets up the daily summary e-mail', async () => {
  await openItem(en.admin.nav.settings);
  const form = staff.getByTestId('daily-summary-settings');
  await expect(form.getByRole('switch', { name: en.admin.settings.summaryOn })).toBeChecked();
  await form.getByLabel(en.admin.settings.summaryTime, { exact: true }).selectOption('17:30');
  await form.getByLabel(en.admin.settings.summaryTopic_errors).uncheck();
  await form.getByLabel(en.admin.settings.reason).fill('I read my e-mails in the afternoon');
  await expectNoSeriousA11yViolations(staff);
  await form.getByRole('button', { name: en.admin.settings.save }).click();
  await expect(form.getByText(en.admin.settings.saved)).toBeVisible();
  await staff.reload();
  await expect(form.getByLabel(en.admin.settings.summaryTime, { exact: true })).toHaveValue('17:30');
  await expect(form.getByLabel(en.admin.settings.summaryTopic_errors)).not.toBeChecked();
  await expect(form.getByLabel(en.admin.settings.summaryTopic_new_accounts)).toBeChecked();
});

test('US-159 TC-551 the platform owner sets the contact address; the landing page shows it', async ({
  browser,
}) => {
  await openItem(en.admin.nav.settings);
  await staff.getByRole('link', { name: en.admin.settings.tabContact, exact: true }).click();
  await expect(staff).toHaveURL(/\/en\/admin\/settings\/contact$/);
  await expect(staff.getByRole('link', { name: en.admin.nav.settings, exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  const form = staff.getByTestId('contact-settings');
  const email = form.getByLabel(en.admin.settings.contactEmail, { exact: true });
  await expect(email).toHaveValue('');
  await expectNoSeriousA11yViolations(staff);
  await email.fill('hello@example.test');
  await form.getByRole('button', { name: en.admin.settings.save }).click();
  await expect(form.getByText(en.admin.settings.contactSaved)).toBeVisible();

  const visitor = await browser.newContext();
  const page = await visitor.newPage();
  await page.goto('/ar');
  await expect(page.getByTestId('landing-contact')).toHaveAttribute('href', 'mailto:hello@example.test');
  await email.fill('');
  await form.getByRole('button', { name: en.admin.settings.save }).click();
  await expect(form.getByText(en.admin.settings.contactRemoved)).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('landing-contact')).toHaveCount(0);
  await visitor.close();
});

test('US-171 TC-572 the platform owner opens Teams; a customer gets the app, links with a code, writes and unlinks', async ({
  browser,
}) => {
  const shared = await signedInContext(browser);
  const page = await shared.newPage();
  await page.goto('/en/settings');
  await expect(page.getByTestId('telegram-settings')).toBeVisible();
  await expect(page.getByTestId('teams-settings')).toHaveCount(0);

  await openItem(en.admin.nav.settings);
  await staff.getByRole('link', { name: en.admin.settings.tabChannels, exact: true }).click();
  await expect(staff).toHaveURL(/\/en\/admin\/settings\/channels$/);
  await expect(staff.getByText(en.admin.settings.whatsappHelp)).toBeVisible();
  const toggle = staff.getByRole('switch', { name: en.admin.settings.teamsSwitch });
  await toggle.click();
  await expect(staff.getByText(en.admin.settings.teamsOn)).toBeVisible();
  await expectNoSeriousA11yViolations(staff);

  await page.reload();
  const section = page.getByTestId('teams-settings');
  await expect(section.getByText(en.teams.adminNotice)).toBeVisible();
  const file = await page.request.get('/api/v1/channels/teams/package');
  expect(file.status(), await file.text()).toBe(200);
  const download = page.waitForEvent('download');
  await page.getByTestId('teams-package').click();
  expect((await download).suggestedFilename()).toBe('moaaztech-squad-teams.zip');
  await page.getByTestId('teams-link-button').click();
  const confirm = page.getByTestId('teams-link-reauth');
  await confirm.locator('input[name=password]').fill(E2E.ownerPassword);
  await confirmWithApp(confirm, page);
  const code = (await page.getByTestId('teams-code-value').textContent())!.trim();
  await expectNoSeriousA11yViolations(page);
  const write = async (text: string, answer: string) => {
    await page.request.post(`${upstreamOrigin}/__test/teams/message`, { data: { text } });
    await expect
      .poll(async () => (await page.request.get(`${upstreamOrigin}/__test/teams`)).text(), {
        timeout: 30_000,
      })
      .toContain(answer);
  };
  await write(code, 'Linked to MoaazTech Squad');
  await expect(page.getByTestId('teams-link')).toContainText('Test Person', { timeout: 15_000 });
  await expect(page.locator('input[name="reminder:teams"]')).toBeEnabled();
  await write('note: written in Teams', 'Saved as a task without a date');
  await page.goto('/ar/settings');
  await expect(page.getByTestId('teams-settings')).toContainText(ar.teams.adminNotice);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);

  await toggle.click(); // the later specs start without Teams
  await expect(staff.getByText(en.admin.settings.teamsOff)).toBeVisible();
  await shared.close();
});

test('US-147 US-150 US-153 TC-525 TC-529 the platform owner opens Google; a customer connects, corrects a card and confirms', async ({
  browser,
}) => {
  const shared = await signedInContext(browser);
  const page = await shared.newPage();
  await page.goto('/en/settings');
  await page.getByRole('link', { name: en.settingsTabs.apps, exact: true }).click();
  await expect(page.getByText(en.apps.noneOpen)).toBeVisible();

  await openItem(en.admin.nav.settings);
  await staff.getByRole('link', { name: en.admin.settings.tabApps, exact: true }).click();
  const toggle = staff.getByRole('switch', { name: en.admin.settings.app_google_calendar });
  await toggle.click();
  await expect(staff.getByText(en.admin.settings.appOn)).toBeVisible();
  await expectNoSeriousA11yViolations(staff);

  await page.reload();
  await page.getByRole('button', { name: `${en.apps.connect}: ${en.apps.app_google_calendar}` }).click();
  await expect(page.getByTestId('app-notice')).toContainText(en.apps.notice_ai);
  const goOn = page.getByRole('button', { name: en.apps.goOn, exact: true });
  await expect(goOn).toBeDisabled();
  await page.getByLabel(en.apps.agree).check();
  await expectNoSeriousA11yViolations(page);
  await goOn.click();
  const confirm = page.getByTestId('app-reauth');
  await confirm.locator('input[name=password]').fill(E2E.ownerPassword);
  await confirmWithApp(confirm, page);
  await expect(page.getByText(fill(en.apps.result_connected, { provider: 'Google' }))).toBeVisible();
  const mine = page.getByTestId('app-connections').getByRole('listitem');
  await expect(mine).toContainText('person@google.test');
  await expect(mine.getByLabel('Coordinator')).toBeChecked();
  await expectNoSeriousA11yViolations(page);

  // The event of today is on the page Today.
  const today = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10); // Riyadh
  const event = {
    id: 'ev-1',
    title: 'Budget review',
    start: `${today}T09:00:00`,
    end: `${today}T10:00:00`,
    guests: ['sara@example.test'],
  };
  const calendar = (events?: unknown[]) =>
    page.request.post(`${upstreamOrigin}/__test/calendar`, { data: { provider: 'google', events } });
  await calendar([event]);
  await page.goto('/en/my-day');
  await expect(page.getByText('Budget review')).toBeVisible();

  // DEF-061: an event that was added on the phone while the page is open is there when the person comes back to it.
  await calendar([event, { ...event, id: 'ev-2', title: 'Added on the phone' }]);
  await page.clock.install();
  await page.goto('/en/my-day');
  await expect(dayEntry(page, 'Added on the phone')).toHaveCount(1);
  await calendar([event]);
  await page.clock.fastForward(31_000);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(dayEntry(page, 'Added on the phone')).toHaveCount(0);

  // US-185, TC-592 (RULE-190): only with the tick an entry is also in Google; a new title and a deletion reach it too.
  const inGoogle = async () => (await calendar()).text();
  await addEntry(page, 'Only in the app tomorrow at 10:00');
  await expect(dayEntry(page, 'Only in the app')).toHaveCount(1);
  expect(await inGoogle()).not.toContain('Only in the app');
  await page.getByTestId('day-box').fill('Plan the workshop tomorrow at 11:00');
  await page.getByRole('button', { name: en.myDay.add, exact: true }).click();
  const proposal = page.getByTestId('day-proposal');
  await proposal.getByRole('checkbox', { name: en.myDay.alsoCalendar }).check();
  await expectNoSeriousA11yViolations(page);
  await proposal.getByRole('button', { name: en.myDay.save, exact: true }).click();
  const workshop = dayEntry(page, 'Plan the workshop');
  await expect(workshop).toContainText('In Google Calendar');
  expect(await inGoogle()).toContain('"title":"Plan the workshop"');
  await workshop.getByRole('button', { name: 'Change: Plan the workshop' }).click();
  const change = page.getByTestId('day-dialog');
  await change.getByLabel(en.myDay.title, { exact: true }).fill('Plan the workshop again');
  await change.getByRole('button', { name: en.myDay.save, exact: true }).click();
  await expect.poll(inGoogle).toContain('"title":"Plan the workshop again"');

  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('composer').fill('@Coordinator please move my budget review to 14:00');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('agent-message').last()).toHaveAttribute('data-status', 'complete');
  const view = { allDay: false, location: null, description: null, guests: event.guests };
  const before = {
    ...view,
    id: event.id,
    title: event.title,
    start: `${today}T09:00:00.000Z`,
    end: `${today}T10:00:00.000Z`,
    guests: [{ email: 'sara@example.test', name: null }],
    canChange: true,
    free: false,
    seriesId: null,
    version: 'v1',
  };
  const added = await page.request.post(`${upstreamOrigin}/__test/app-card`, {
    data: {
      threadId: page.url().split('/').at(-1),
      kind: 'event_update',
      payload: {
        event: {
          ...view,
          title: event.title,
          start: `${today}T11:00:00.000Z`,
          end: `${today}T12:00:00.000Z`,
        },
        scope: 'one',
      },
      before,
    },
  });
  expect(added.status()).toBe(201);
  await page.reload();
  const card = page.getByTestId('app-card');
  await expect(card).toHaveAttribute('data-state', 'open');
  await expect(card).toContainText('sara@example.test');
  await expect(card.locator('del')).toHaveCount(1); // only the time is different
  await expectNoSeriousA11yViolations(page);
  await card.getByRole('button', { name: en.appCards.edit, exact: true }).click();
  await card.getByLabel(en.appCards.title, { exact: true }).fill('Budget review, short');
  await card.getByRole('button', { name: en.appCards.save, exact: true }).click();
  await expect(card.locator('del')).toHaveCount(2);
  expect(await (await calendar()).text()).toContain('"title":"Budget review"');
  await card.getByRole('button', { name: en.appCards.confirm, exact: true }).click();
  await expect(card).toHaveAttribute('data-state', 'done');
  expect(await (await calendar()).text()).toContain('"title":"Budget review, short"');

  // DEF-055: a card with a question of Google; "Don't allow" changes nothing.
  const asked = await page.request.post(`${upstreamOrigin}/__test/app-card`, {
    data: {
      threadId: page.url().split('/').at(-1),
      kind: 'event_cancel',
      payload: {
        event: {
          ...view,
          title: event.title,
          start: `${today}T09:00:00.000Z`,
          end: `${today}T10:00:00.000Z`,
        },
        scope: 'one',
        ask: {
          title: 'Allow MoaazTech Squad to use delete_event?',
          message: 'This will cancel **Budget review** for `sara@example.test`.',
          options: [
            { id: 'ALLOW_ONCE', label: 'Allow once' },
            { id: 'DENY_ONCE', label: "Don't allow" },
          ],
          key: 'approval_choice',
          field: 'approval_choice',
          state: 'mark',
          answers: {},
        },
      },
      before,
    },
  });
  expect(asked.status()).toBe(201);
  await page.reload();
  const question = page.getByTestId('app-question');
  await expect(question.locator('strong')).toHaveText('Budget review');
  await expect(question.getByRole('button')).toHaveText(['Allow once', "Don't allow"]);
  await expectNoSeriousA11yViolations(page);
  await question.getByRole('button', { name: "Don't allow" }).click();
  await expect(question).toBeHidden();
  await expect(card.last()).toHaveAttribute('data-state', 'discarded');

  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of [page.url().replace('/en/', '/ar/'), '/ar/settings/apps']) {
    await page.goto(path);
    await expect(page.getByTestId('app-card').or(page.getByTestId('app-connections')).first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  }
  const row = page.getByTestId('app-connections');
  await row.getByRole('button', { name: ar.apps.disconnect, exact: true }).click();
  await page.locator('dialog[open]').getByRole('button', { name: ar.apps.disconnect, exact: true }).click();
  await expect(page.getByText(ar.apps.mineEmpty)).toBeVisible();

  await toggle.click(); // the later specs start without apps
  await expect(staff.getByText(en.admin.settings.appOff)).toBeVisible();
  await shared.close();
});

test('US-151 US-152 TC-531 a customer connects Outlook mail, corrects a prepared mail and sends it once', async ({
  browser,
}) => {
  test.setTimeout(60_000);
  const shared = await signedInContext(browser);
  const page = await shared.newPage();
  await openItem(en.admin.nav.settings);
  await staff.getByRole('link', { name: en.admin.settings.tabApps, exact: true }).click();
  const toggle = staff.getByRole('switch', { name: en.admin.settings.app_microsoft_mail });
  await toggle.click();
  await expect(toggle).toBeChecked();
  await page.goto('/en/settings/apps');
  const row = page.getByTestId('apps').getByRole('listitem').filter({ hasText: en.apps.app_microsoft_mail });
  await expect(row).toContainText(en.apps.reason_not_in_plan); // off in every plan until the owner switches it on
  await page.request.post(`${upstreamOrigin}/__test/mail-plan`, { data: { on: true } });
  await page.reload();
  await page.getByRole('button', { name: `${en.apps.connect}: ${en.apps.app_microsoft_mail}` }).click();
  await expect(page.getByTestId('app-notice')).toContainText(en.apps.notice_mail_send);
  await page.getByLabel(en.apps.agree).check();
  await expectNoSeriousA11yViolations(page);
  await page.getByRole('button', { name: en.apps.goOn, exact: true }).click();
  const confirm = page.getByTestId('app-reauth');
  await confirm.locator('input[name=password]').fill(E2E.ownerPassword);
  await confirmWithApp(confirm, page);
  await expect(page.getByText(fill(en.apps.result_connected, { provider: 'Microsoft' }))).toBeVisible();

  await page.goto('/en/chat');
  await page.getByRole('button', { name: en.chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  await page.getByTestId('composer').fill('@Coordinator please answer Sara that Sunday works');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(page.getByTestId('agent-message').last()).toHaveAttribute('data-status', 'complete');
  const added = await page.request.post(`${upstreamOrigin}/__test/app-card`, {
    data: {
      threadId: page.url().split('/').at(-1),
      kind: 'mail',
      payload: {
        mail: { to: ['sara@example.test'], cc: [], subject: 'Sunday', text: 'Dear Sara,\n\nSunday works.' },
      },
      before: null,
    },
  });
  expect(added.status()).toBe(201);
  await page.reload();
  const card = page.getByTestId('app-card');
  await expect(card).toContainText('sara@example.test');
  await expect(card).toContainText(en.appCards.newRecipient);
  await expectNoSeriousA11yViolations(page);
  await card.getByRole('button', { name: en.appCards.edit, exact: true }).click();
  await card.getByLabel(en.appCards.text, { exact: true }).fill('Dear Sara,\n\nSunday at ten works.');
  await expectNoSeriousA11yViolations(page);
  await card.getByRole('button', { name: en.appCards.save, exact: true }).click();
  await expect(card).toContainText('Sunday at ten works.');
  const sent = async () =>
    (await (await page.request.post(`${upstreamOrigin}/__test/mail-plan`, { data: {} })).json()) as {
      sent: unknown[];
    };
  expect((await sent()).sent).toHaveLength(0);
  await card.getByRole('button', { name: en.appCards.send, exact: true }).click();
  await expect(card).toHaveAttribute('data-state', 'done');
  await expect(card).toContainText(en.appCards.state_sent);
  const after = await sent();
  expect(after.sent).toHaveLength(1);
  expect(JSON.stringify(after.sent)).toContain('Sunday at ten works.');

  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto(page.url().replace('/en/', '/ar/'));
  await expect(page.getByTestId('app-card')).toContainText(ar.appCards.state_sent);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await page.goto('/ar/settings/apps');
  await page
    .getByTestId('app-connections')
    .getByRole('button', { name: ar.apps.disconnect, exact: true })
    .click();
  await page.locator('dialog[open]').getByRole('button', { name: ar.apps.disconnect, exact: true }).click();
  await expect(page.getByText(ar.apps.mineEmpty)).toBeVisible();
  await page.request.post(`${upstreamOrigin}/__test/mail-plan`, { data: { on: false } });
  await toggle.click(); // the later specs start without apps
  await expect(toggle).not.toBeChecked();
  await shared.close();
});

test('US-148 TC-527 TC-569 files from OneDrive and Google Drive become knowledge; ending Google removes its copies', async ({
  browser,
}) => {
  test.setTimeout(90_000); // two connections, each with a password and a new code
  const shared = await signedInContext(browser);
  const page = await shared.newPage();
  const store = (provider: string, files: unknown[]) =>
    page.request.post(`${upstreamOrigin}/__test/calendar`, { data: { provider, files } });
  await store('microsoft', [
    { id: 'dir', name: 'Work folder' },
    { id: 'one', name: 'Holiday rules.txt', parent: 'dir', text: 'Everybody has 30 days.' },
    { id: 'film', name: 'Film.mp4', parent: 'dir', text: 'x' },
  ]);
  await store('google', [{ id: 'drive-1', name: 'Price list', mimeType: 'text/plain', text: 'Ten each.' }]);

  await openItem(en.admin.nav.settings);
  await staff.getByRole('link', { name: en.admin.settings.tabApps, exact: true }).click();
  const names = { microsoft: en.apps.app_microsoft_files, google: en.apps.app_google_files };
  const switches = [en.admin.settings.app_microsoft_files, en.admin.settings.app_google_files];
  for (const name of switches) {
    const toggle = staff.getByRole('switch', { name });
    await toggle.click();
    await expect(toggle).toBeChecked();
  }

  for (const provider of ['microsoft', 'google'] as const) {
    await page.goto('/en/settings/apps');
    await page.getByRole('button', { name: `${en.apps.connect}: ${names[provider]}` }).click();
    await expect(page.getByTestId('app-notice')).toContainText(en.apps[`notice_files_${provider}`]);
    await page.getByLabel(en.apps.agree).check();
    await page.getByRole('button', { name: en.apps.goOn, exact: true }).click();
    const confirm = page.getByTestId('app-reauth');
    await confirm.locator('input[name=password]').fill(E2E.ownerPassword);
    await confirmWithApp(confirm, page);
    await expect(
      page.getByText(fill(en.apps.result_connected, { provider: en.apps[provider] })),
    ).toBeVisible();
  }

  // OneDrive: folder by folder, only what can be added.
  await page.goto('/en/knowledge');
  await page.getByTestId('cloud-files').click();
  const dialog = page.locator('dialog[open]');
  await dialog.getByRole('button', { name: 'Work folder' }).click();
  await expect(dialog.getByLabel('Film.mp4')).toBeDisabled();
  await dialog.getByLabel('Holiday rules.txt').check();
  await expectNoSeriousA11yViolations(page);
  await dialog.getByTestId('cloud-files-add').click();
  const row = (name: string) => page.getByTestId('documents').getByRole('listitem').filter({ hasText: name });
  // Asked once for each AI provider; an earlier test may have answered it.
  const accept = page.getByRole('button', { name: en.uploadNotice.accept, exact: true });
  await expect(accept.or(row('Holiday rules.txt'))).toBeVisible();
  if (await accept.isVisible()) await accept.click();
  await expect(row('Holiday rules.txt')).toContainText(en.knowledgeFiles.from_microsoft);
  await expect(
    row('Holiday rules.txt').getByRole('button', { name: en.knowledgeFiles.getNewest }),
  ).toBeVisible();

  // Google Drive: its own window, then back here.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/ar/knowledge');
  await page.getByTestId('cloud-files').click();
  await dialog.getByRole('radio', { name: ar.cloudFiles.google }).check();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  ).toBeLessThanOrEqual(0);
  await dialog.getByRole('button', { name: ar.cloudFiles.openGoogle, exact: true }).click();
  await expect(page).toHaveURL(/\/ar\/knowledge\?/);
  await dialog.getByTestId('cloud-files-add').click();
  await expect(row('Price list.txt')).toContainText(ar.knowledgeFiles.from_google);

  await page.goto('/en/settings/apps');
  for (const [provider, address] of [
    ['google', 'person@google.test'],
    ['microsoft', 'person@microsoft.test'],
  ] as const) {
    const mine = page.getByTestId('app-connections').getByRole('listitem').filter({ hasText: address });
    await mine.getByRole('button', { name: en.apps.disconnect, exact: true }).click();
    if (provider === 'google') await expect(dialog).toContainText('Google Drive');
    await dialog.getByRole('button', { name: en.apps.disconnect, exact: true }).click();
    await expect(mine).toHaveCount(0);
  }
  await page.goto('/en/knowledge');
  await expect(row('Holiday rules.txt')).toBeVisible();
  await expect(row('Price list.txt')).toHaveCount(0);

  for (const name of switches) {
    const toggle = staff.getByRole('switch', { name }); // the later specs start without apps
    await toggle.click();
    await expect(toggle).not.toBeChecked();
  }
  await shared.close();
});

test('US-113 US-128 TC-421 the platform owner makes an agent: draft, publish with password and code, switch on', async () => {
  await openItem(en.admin.nav.agents);
  await expect(staff.getByTestId('catalogue-agents').getByRole('row')).toHaveCount(9); // the header and the 8 built-in ones
  await expectNoSeriousA11yViolations(staff);
  await staff.getByRole('link', { name: en.admin.agents.new }).click();
  const form = staff.getByTestId('catalogue-agent-form');
  await form.locator('input[name=nameEn]').fill('Procurement');
  await form.locator('input[name=nameAr]').fill('المشتريات');
  await form.locator('input[name=roleEn]').fill('Procurement lead: suppliers and offers.');
  await form.locator('input[name=roleAr]').fill('قائد المشتريات: الموردون والعروض.');
  await form.locator('input[name=aliases]').fill('@Buyer @BA');
  await form.locator('textarea[name=instructions]').fill('Compare suppliers by price and quality.');
  await form.locator('textarea[name=reason]').fill('Customers asked for it');
  await form.getByRole('button', { name: en.admin.agents.saveDraft }).click();
  await expect(form.getByRole('alert')).toContainText(en.errors.AGENT_NAME_TAKEN); // RULE-006: @BA is taken
  await form.locator('input[name=aliases]').fill('@Buyer');
  await form.getByRole('button', { name: en.admin.agents.saveDraft }).click();

  await expect(staff.getByRole('heading', { level: 1, name: 'Procurement' })).toBeVisible();
  await expect(staff.getByTestId('agent-state')).toHaveText(en.admin.agents.notPublished);
  await expectNoSeriousA11yViolations(staff);
  await staff
    .getByTestId('version-actions')
    .getByRole('button', { name: en.admin.agents.publish, exact: true })
    .click();
  const dialog = staff.locator('dialog[data-testid=reason-dialog][open]');
  await dialog.locator('textarea[name=reason]').fill('Read and tested');
  await dialog.getByTestId('reason-confirm').click();
  const proof = staff.getByTestId('staff-reauth');
  await proof.locator('input[name=password]').fill(PASSWORD);
  await proof.getByRole('button', { name: en.admin.code.use_backup_code }).click();
  await proof.locator('input[name=backupCode]').fill(backupCodes[2]!);
  await proof.getByRole('button', { name: en.admin.security.continue }).click();
  await expect(dialog).toBeHidden();
  await expect(staff.getByTestId('agent-state')).toHaveText(en.admin.agents.off);

  const actions = staff.getByTestId('catalogue-agent-actions');
  await actions.getByRole('button', { name: en.admin.agents.turnOn }).click();
  await dialog.locator('textarea[name=reason]').fill('Ready');
  await dialog.getByTestId('reason-confirm').click();
  await expect(staff.getByTestId('agent-state')).toHaveText(en.admin.agents.on);
  expect((await auditActions()).filter((a) => a.startsWith('catalogue.')).sort()).toEqual([
    'catalogue.change',
    'catalogue.create',
    'catalogue.publish',
  ]);

  // SEC-065, W-C5: the next draft shows its differences to the version in use.
  await expect(staff.getByTestId('version-changes')).toHaveCount(0);
  await form.locator('textarea[name=instructions]').fill('Compare suppliers by price, quality and delivery.');
  await form.locator('textarea[name=reason]').fill('Delivery matters too');
  await form.getByRole('button', { name: en.admin.agents.saveDraft }).click();
  const changes = staff.getByTestId('version-changes').getByRole('listitem');
  await expect(changes).toHaveText([
    `${en.admin.agents.removed}: Compare suppliers by price and quality.`,
    `${en.admin.agents.added}: Compare suppliers by price, quality and delivery.`,
  ]);
  await expectNoSeriousA11yViolations(staff);
});

test('US-142 TC-514 the trial gets a list of three agents, of which a customer chooses two', async () => {
  await openItem(en.admin.nav.plans);
  await expectNoSeriousA11yViolations(staff);
  await staff
    .getByTestId('staff-plans')
    .getByRole('row')
    .filter({ hasText: en.admin.plans.default })
    .getByRole('link')
    .click();
  const form = staff.getByTestId('plan-form');
  await form.getByRole('switch', { name: en.admin.plans.allAgents }).uncheck();
  await form.locator('input[name=enabledAgentLimit]').fill('2');
  await form.getByRole('button', { name: en.admin.plans.save }).click();
  await expect(form.getByRole('alert')).toContainText(en.admin.plans.needAgents); // EC-277
  for (const name of ['HR', 'Procurement', 'Finance'])
    await form.getByRole('button', { name: `${en.admin.plans.add} ${name}`, exact: true }).click();
  await expect(form.getByText('The customer chooses 2 of these 3 agents.')).toBeVisible();
  await form.locator('input[name=enabledAgentLimit]').fill('3');
  await expect(form.getByText(en.admin.plans.customerGetsAll)).toBeVisible();
  await form.locator('input[name=enabledAgentLimit]').fill('2');
  await form.getByRole('button', { name: `${en.admin.plans.moveUp} Finance`, exact: true }).click();
  await expect(form.getByTestId('plan-agent-list').getByRole('listitem')).toContainText([
    'HR',
    'Finance',
    'Procurement',
  ]);
  await expectNoSeriousA11yViolations(staff);
  await form.getByRole('button', { name: en.admin.plans.save }).click();
  await expect(form.getByText(en.admin.plans.saved)).toBeVisible();
  await staff.reload();
  await expect(staff.getByTestId('plan-agent-list').getByRole('listitem')).toHaveCount(3);
});

test('US-114 TC-425 TC-469 a new customer waits; the platform owner activates the account from the portal', async () => {
  await resetEmailCodes(customer);
  await customer.goto('/en/sign-up');
  const form = customer.getByTestId('sign-up-form');
  await form.locator('input[name=email]').fill(CUSTOMER);
  await form.locator('input[name=newPassword]').fill(CUSTOMER_PASSWORD);
  await form.locator('input[name=confirmPassword]').fill(CUSTOMER_PASSWORD);
  await form.locator('input[name=acceptTerms]').check();
  await form.locator('button[type=submit]').click();
  await customer
    .getByTestId('sign-up-code')
    .locator('input[name=otp]')
    .fill(await emailedCode(customer));
  await expect(customer.getByTestId('account-waiting')).toBeVisible();

  const before = await views();
  // The numbers are kept for a minute per time zone: another zone asks for new ones.
  const numbers = /\/api\/v1\/admin\/dashboard\?/;
  await staff.route(numbers, (route) =>
    route.continue({
      url: route
        .request()
        .url()
        .replace(/timeZone=.*/, 'timeZone=Asia%2FTokyo'),
    }),
  );
  await staff.goto('/en/admin');
  await expect(staff.getByTestId('attention')).toContainText(/accounts? waits? for activation/); // TC-506; earlier specs leave some
  await staff.getByTestId('attention').getByRole('link').first().click();
  await expect(staff).toHaveURL(/\/en\/admin\/accounts\?state=read_only$/);
  await staff.unroute(numbers);
  await openItem(en.admin.nav.accounts);
  await staff.getByRole('searchbox').fill('noura');
  await staff.getByRole('button', { name: en.admin.accounts.searchButton }).click();
  const row = staff.getByTestId('staff-accounts').getByRole('row').filter({ hasText: CUSTOMER });
  await expect(row).toContainText(en.admin.status.waiting);
  await expectNoSeriousA11yViolations(staff);
  await row.getByRole('link').hover();
  expect(await views()).toBe(before); // the list alone is not a view of an account

  await row.getByRole('link').click();
  await expect(staff.getByRole('heading', { name: CUSTOMER })).toBeVisible();
  await expect(staff.getByTestId('staff-members')).toContainText(CUSTOMER);
  expect(await views()).toBe(before + 1); // written once, also with the language links on the page
  await staff
    .getByTestId('account-actions')
    .getByRole('button', { name: en.admin.actions.active, exact: true })
    .click();
  const dialog = staff.getByTestId('account-state-dialog');
  await expect(dialog.locator('select[name=planId] option:checked')).toContainText('14 days');
  await expectNoSeriousA11yViolations(staff);
  await dialog.getByRole('button', { name: en.admin.actions.cancel }).click();
  await changeState(en.admin.actions.active, 'Known customer', en.admin.actions.now_active);
  await expect(staff.getByTestId('account-actions')).toContainText(en.admin.actions.done_active);
  await expect(staff.getByTestId('account-facts')).toContainText(en.admin.account.planEnds);

  await customer.reload();
  await expect(customer.getByTestId('profile-button-account')).toHaveText(en.accounts.individual);
  await expect(customer.getByTestId('account-waiting')).toHaveCount(0);
  // US-156: the owner of the account finds the plan, its last day and its limits in the settings.
  await customer.goto('/en/settings');
  await customer.getByRole('link', { name: en.settingsTabs.plan, exact: true }).click();
  await expect(customer.getByTestId('your-plan')).toContainText('Until');
  await expect(customer.getByTestId('your-plan')).toContainText('14 days left');
  await expect(customer.getByTestId('plan-limit-searches')).toContainText(/\d+ of [\d,]+/);
  await expect(customer.getByTestId('plan-limit-members')).toHaveCount(0);
  await expectNoSeriousA11yViolations(customer);
  // DEV-277: the plans open inside the settings, and the way back leads to the plan.
  await customer.getByRole('link', { name: en.yourPlan.seePrices }).click();
  await expect(customer).toHaveURL(/\/en\/settings\/plan\/all$/);
  await expect(customer.getByRole('heading', { level: 1 })).toHaveText(en.yourPlan.allTitle);
  await expect(customer.getByTestId('section-tabs').locator('[aria-current=page]')).toHaveText(
    en.settingsTabs.plan,
  );
  await expectNoSeriousA11yViolations(customer);
  await customer.getByRole('link', { name: en.yourPlan.back }).click();
  await expect(customer.getByTestId('your-plan')).toBeVisible();
  await expect
    .poll(async () => {
      const mail = await staff.request.get(
        `${upstreamOrigin}/__test/mail?to=${encodeURIComponent(CUSTOMER)}`,
      );
      return ((await mail.json()) as { subject: string }).subject;
    })
    .toContain('active');
});

test('US-143 US-145 TC-515 TC-521 the customer chooses two agents for good; the staff can swap one', async () => {
  await customer.goto('/en/agents');
  await customer.waitForLoadState('networkidle');
  const card = (slug: string) => customer.getByTestId('agent-list').locator(`li[data-slug="${slug}"]`);
  await expect(customer.getByTestId('agent-list').locator('h2')).toHaveText(['HR', 'Finance', 'Procurement']);
  const count = customer.getByTestId('chosen-count');
  await expect(count).toHaveText('0 of 2 agents chosen');
  const choose = async (slug: string, confirm = true) => {
    await card(slug)
      .getByRole('button', { name: /Choose/ })
      .click();
    const dialog = customer.getByTestId('choose-agent-dialog');
    await expect(dialog).toContainText('You cannot change this later.');
    if (slug === 'hr' && !confirm) await expectNoSeriousA11yViolations(customer);
    if (confirm) await customer.getByTestId('choose-agent-confirm').click();
    else await dialog.getByRole('button', { name: en.agents.cancel }).click();
    await expect(dialog).toBeHidden();
  };
  await choose('hr', false);
  await expect(count).toHaveText('0 of 2 agents chosen');
  await choose('hr');
  await expect(count).toHaveText('1 of 2 agents chosen');
  await choose('procurement');
  await expect(count).toHaveText('2 of 2 agents chosen');
  // US-146, TC-523 (RULE-148): this plan has no Coordinator, so there is no agenda, and no notes, tasks and reminders.
  await expect(customer.getByRole('link', { name: en.nav.chat, exact: true })).toBeVisible();
  await expect(customer.getByRole('link', { name: en.nav.myDay, exact: true })).toHaveCount(0);
  await customer.goto('/en/my-day');
  await expect(customer).toHaveURL(/\/en$/);
  await customer.goto('/en/agents');
  await customer.waitForLoadState('networkidle');
  await expect(card('finance').getByRole('button')).toHaveCount(0);
  await expect(customer.getByText(en.agents.noPlaceLeft)).toBeVisible();
  await card('hr').getByRole('button', { name: 'Disable HR' }).click();
  await expect(card('hr')).toContainText(en.agents.disabled);
  await expect(count).toHaveText('2 of 2 agents chosen');
  await expectNoSeriousA11yViolations(customer);

  await staff.reload();
  const section = staff.getByTestId('account-agents');
  await section.getByRole('button', { name: `${en.admin.accountAgents.swap} HR` }).click();
  const dialog = staff.getByTestId('swap-agent-dialog');
  await expect(dialog.locator('select[name=addAgentId] option')).toHaveText(['Finance']);
  await dialog.locator('textarea[name=reason]').fill('Asked by e-mail');
  await expectNoSeriousA11yViolations(staff);
  await staff.getByTestId('swap-agent-confirm').click();
  await expect(section).toContainText('HR was swapped for Finance.');
  await customer.goto('/en/agents');
  await expect(card('finance')).toContainText(en.agents.enabled);
  await expect(card('hr')).toContainText(en.agents.notChosen);
  await expect(count).toHaveText('2 of 2 agents chosen');
});

test('US-116 TC-433 EC-210 deactivated: the customer cannot open the account until it is active again', async () => {
  await changeState(en.admin.actions.deactivated, 'Asked by the customer', en.admin.actions.now_deactivated);
  await expect(staff.getByTestId('account-actions')).toContainText(en.admin.actions.done_deactivated);
  await customer.goto('/en');
  await expect(customer).toHaveURL(/\/en\/(sign-in|accounts?)/);

  await changeState(en.admin.actions.active, 'Solved', en.admin.actions.now_active);
  await expect(staff.getByTestId('account-actions')).toContainText(en.admin.actions.done_active);
  expect((await auditActions()).filter((a) => a === 'account.state_change')).toHaveLength(3);
});

test('US-133 TC-483 RULE-136 new backup codes: the old ones stop working, a new one signs in', async () => {
  await (await personMenu()).getByRole('menuitem', { name: en.admin.nav.security }).click();
  await staff.getByRole('button', { name: en.admin.security.newCodes }).click();
  const form = staff.getByTestId('staff-reauth');
  await form.locator('input[name=password]').fill(PASSWORD);
  await form.getByRole('button', { name: en.admin.code.use_backup_code }).click();
  await form.locator('input[name=backupCode]').fill(backupCodes[0]!);
  await expectNoSeriousA11yViolations(staff);
  await form.getByRole('button', { name: en.admin.security.continue }).click();
  await expect(staff.getByTestId('backup-code')).toHaveCount(10);
  freshCodes = await staff.getByTestId('backup-code').allInnerTexts();
  await staff.getByTestId('backup-codes-saved').click();
  await expect(staff.getByTestId('staff-backup-codes')).toContainText(
    fill(en.admin.security.codesLeft, { remaining: '10', total: '10' }),
  );

  await signOut();
  await password(staff);
  const step = staff.getByTestId('staff-code-step');
  await step.getByRole('button', { name: en.admin.code.use_backup_code }).click();
  await step.locator('input[name=backupCode]').fill(backupCodes[1]!);
  await step.locator('button[type=submit]').click();
  await expect(step.getByRole('alert')).toBeVisible();
  await step.locator('input[name=backupCode]').fill(freshCodes[0]!);
  await step.locator('button[type=submit]').click();
  await expect(staff).toHaveURL(/\/en\/admin$/);
});

test('US-138 TC-506 TC-508 the dashboard and the menu look like the user app; the theme stays on the device', async () => {
  await staff.goto('/en/admin');
  await expect(staff.getByRole('heading', { level: 1 })).toHaveText(en.admin.dashboard.title);
  for (const id of ['stat-users', 'stat-accounts', 'stat-trials', 'stat-answers', 'stat-failures'])
    await expect(staff.getByTestId(id)).toContainText(/\d/);
  await expect(staff.getByTestId('new-users-chart').getByRole('listitem')).toHaveCount(14);
  await expect(staff.getByTestId('top-agents')).toBeVisible();
  const nav = staff.getByRole('navigation', { name: en.admin.nav.label });
  await expect(nav.getByRole('link')).toHaveText([
    en.admin.nav.dashboard,
    en.admin.nav.accounts,
    en.admin.nav.agents,
    en.admin.nav.plans,
    en.admin.nav.ai,
    en.admin.nav.searches,
    en.admin.nav.errors,
    en.admin.nav.staff,
    en.admin.nav.audit,
    en.admin.nav.settings,
    en.admin.nav.chat,
    en.admin.nav.knowledge,
    en.admin.nav.myDay,
    en.admin.nav.notifications,
  ]);
  await expect(nav.getByTestId('active-marker')).toHaveCount(1);
  await expectNoSeriousA11yViolations(staff);

  await (await personMenu()).getByRole('menuitemradio', { name: en.appearance.dark }).click();
  await staff.reload();
  await expect(staff.locator('html')).toHaveAttribute('data-theme', 'dark');
  await (await personMenu()).getByRole('menuitemradio', { name: en.appearance.auto }).click();
  await staff.keyboard.press('Escape');
  await expect(staff.locator('html')).toHaveAttribute('data-theme', 'auto');
});

test('US-126 TC-466 API-209 the web searches of all accounts, by month', async () => {
  await openItem(en.admin.nav.searches);
  await expect(staff.getByRole('heading', { level: 1 })).toHaveText(en.admin.searchUsage.title);
  await expect(staff.getByTestId('search-usage-totals')).toContainText(en.admin.searchUsage.totalAtLimit);
  await expectNoSeriousA11yViolations(staff);
  await staff.getByRole('combobox', { name: en.admin.searchUsage.month }).selectOption({ index: 1 });
  await expect(staff.getByText(en.admin.searchUsage.pastNote)).toBeVisible();
});

test('US-139 TC-509 RULE-142 the platform connects and tests its own AI key', async () => {
  await openItem(en.admin.nav.ai);
  const main = staff.getByTestId('platform-ai-primary');
  await expect(main).toContainText(en.admin.ai.notConnected);
  await expectNoSeriousA11yViolations(staff);
  const dialog = staff.getByTestId('platform-ai-dialog');
  const connect = async (key: string) => {
    await main.getByRole('button', { name: en.admin.ai.connect }).click();
    const form = staff.getByTestId('platform-ai-form');
    await form.locator('select[name=provider]').selectOption('anthropic');
    await form.locator('input[name=apiKey]').fill(key);
    await form.locator('input[name=label]').fill('Portal');
    await form.getByRole('button', { name: en.admin.ai.testAndSave }).click();
  };
  await connect('sk-revoked-e2e-0000');
  const proof = staff.getByTestId('staff-reauth');
  await proof.locator('input[name=password]').fill(PASSWORD);
  await proof.getByRole('button', { name: en.admin.code.use_backup_code }).click();
  await proof.locator('input[name=backupCode]').fill(freshCodes[1]!);
  await expectNoSeriousA11yViolations(staff);
  await proof.getByRole('button', { name: en.admin.security.continue }).click();
  await expect(dialog.getByRole('alert')).toContainText(en.errors.AI_KEY_REJECTED);
  await dialog.getByRole('button', { name: en.admin.ai.cancel }).click();
  await expect(main).toContainText(en.admin.ai.notConnected); // EC-266: a refused key is not saved

  await connect('sk-valid-e2e-portal-b7Q3'); // the proof of a moment ago is still good
  await expect(main.getByTestId('key-last4')).toHaveText('…b7Q3');
  await expect(main).toContainText(en.admin.ai.status_active);
  await expect(staff.locator('body')).not.toContainText('sk-valid-e2e-portal');
  await main.getByRole('button', { name: en.admin.ai.test }).click();
  await expect(staff.getByText(en.admin.ai.testOk)).toBeVisible();
});

test('US-144 US-140 TC-518 TC-512 the platform owner trains a draft with a file and a text, then tests it', async () => {
  const agents = en.admin.agents;
  await openItem(en.admin.nav.agents);
  await staff.getByRole('link', { name: 'Procurement' }).click();
  const training = staff.getByTestId('catalogue-training');
  await expect(training).toContainText(agents.trainingEmpty);
  const picker = staff.getByTestId('training-files');
  const guide = {
    name: 'supplier-guide.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Ask for three offers'),
  };
  await picker.setInputFiles(guide);
  await expect(training.getByRole('alert')).toHaveText(agents.rightsNeeded);
  await training.getByRole('checkbox').check();
  // What is typed in the text of the agent stays while files are added.
  const instructions = staff.getByTestId('catalogue-agent-form').locator('textarea[name=instructions]');
  await instructions.fill('Not saved yet');
  await picker.setInputFiles([
    guide,
    { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('x') },
    { name: 'broken.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a PDF') },
  ]);
  await expect(training.getByText('One item added.')).toBeVisible();
  await expect(training.getByRole('alert')).toHaveCount(2);
  await expect(training.getByRole('listitem')).toHaveCount(2);
  await expect(training.getByRole('listitem').first()).toContainText(agents.knowledge_ready);
  await expect(training.getByRole('listitem').last()).toContainText(agents.knowledge_refused);
  await expect(instructions).toHaveValue('Not saved yet');

  await training.getByRole('button', { name: agents.addText }).click();
  const text = staff.getByTestId('training-text');
  await text.locator('input[name=title]').fill('Payment terms');
  await text.locator('textarea[name=text]').fill('Suppliers are paid after 30 days.');
  await text.getByRole('button', { name: agents.add, exact: true }).click();
  await expect(training.getByRole('listitem')).toHaveCount(3);
  await expectNoSeriousA11yViolations(staff);
  await training.getByRole('button', { name: fill(agents.removeItem, { name: 'broken.pdf' }) }).click();
  await expect(training.getByRole('listitem')).toHaveCount(2);
  await expect(staff.getByTestId('version-changes')).toContainText('supplier-guide.md'); // SEC-065

  const chat = staff.getByTestId('agent-test');
  await chat.locator('textarea[name=message]').fill('How many offers do we need?');
  await chat.getByRole('button', { name: agents.testSend }).click();
  await expect(chat.getByRole('listitem')).toHaveCount(2);
  await expect(chat).toContainText('199');
  await expectNoSeriousA11yViolations(staff);
  await staff.reload();
  await expect(chat.getByRole('listitem')).toHaveCount(0); // RULE-143: nothing is kept
});

test('US-161 US-163 TC-554 TC-558 a skill in the draft, and the check in Arabic and English', async () => {
  const agents = en.admin.agents;
  await openItem(en.admin.nav.agents);
  await staff.getByRole('link', { name: 'Procurement' }).click();
  const form = staff.getByTestId('catalogue-agent-form');
  const editor = staff.getByTestId('skills-editor');
  await editor.getByRole('button', { name: agents.skillAdd }).click();
  for (const [name, value] of [
    [agents.skill_nameEn, 'Compare offers'],
    [agents.skill_nameAr, 'قارن العروض'],
    [agents.skill_descriptionEn, 'Compares the offers of suppliers.'],
    [agents.skill_descriptionAr, 'يقارن عروض الموردين.'],
    [agents.skill_hintEn, 'Attach the offers.'],
    [agents.skill_hintAr, 'أرفق العروض.'],
    [agents.skill_method, 'Make a table of the offers and name the best one.'],
  ] as const) {
    await editor.getByLabel(name).fill(value);
  }
  await expectNoSeriousA11yViolations(staff);
  await form.locator('textarea[name=reason]').fill('A first skill');
  await form.getByRole('button', { name: agents.saveDraft }).click();
  await expect(staff.getByTestId('version-changes')).toContainText('Compare offers');

  const check = staff.getByTestId('language-check');
  await expect(check).toContainText(agents.checkNever);
  await check.getByRole('button', { name: agents.checkRun }).click();
  // Two questions in each language, and their answers to read; what fails is tested in language-check.test.ts.
  await expect(check.getByTestId('check-answers').getByText('Answer from')).toHaveCount(4);
  await expect(check.getByTestId('check-en')).toContainText(agents.checkPassed);
  await expect(check.getByTestId('check-ar')).toBeVisible();
  await expectNoSeriousA11yViolations(staff);
});

test('US-158 TC-544 my workspace: empty at first, chat with the key of the platform, knowledge and Coordinator', async () => {
  const menu = staff.getByRole('navigation', { name: en.admin.nav.label });
  await expect(menu).toContainText(en.admin.nav.workspace);
  await openItem(en.admin.nav.chat);
  // RULE-012: first the notice about the provider.
  const notice = staff.getByTestId('workspace-notice');
  await expect(notice).toContainText('Anthropic');
  await expectNoSeriousA11yViolations(staff);
  await notice.getByRole('button', { name: en.uploadNotice.accept }).click();
  await staff.getByRole('button', { name: en.chat.newThread, exact: true }).first().click(); // an empty list has one too
  await expect(staff).toHaveURL(/\/en\/admin\/workspace\/chat\/[0-9a-f-]{36}$/);
  await expect(menu.getByRole('link', { name: en.admin.nav.chat, exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await staff.getByTestId('composer').fill('@Finance explain sukuk');
  await staff.getByRole('button', { name: en.chat.send, exact: true }).click();
  const reply = staff.getByTestId('agent-message').last();
  await expect(reply).toHaveAttribute('data-status', 'complete');
  await expect(reply).toContainText('Answer from');
  await expectNoSeriousA11yViolations(staff);

  await openItem(en.admin.nav.knowledge);
  await expect(staff.getByRole('heading', { name: en.knowledge.title, level: 1 })).toBeVisible();
  const tabs = staff.getByRole('navigation', { name: en.knowledge.tabsLabel });
  await tabs.getByRole('link', { name: en.knowledge.tabItems, exact: true }).click();
  await expect(staff).toHaveURL(/\/en\/admin\/workspace\/knowledge\/items$/);
  await staff.getByTestId('kb-add-open').click();
  await staff.getByTestId('kb-body').fill('The platform fee is 20 dollars');
  await staff.getByRole('button', { name: en.kb.add, exact: true }).click();
  await expect(staff.locator('main').getByText('The platform fee is 20 dollars').last()).toBeVisible();
  await staff.getByTestId('tab-trash').click(); // US-187: also in the workspace
  await expect(staff).toHaveURL(/\/en\/admin\/workspace\/knowledge\/trash$/);
  await expect(staff.getByText(en.trash.knowledgeIntro)).toBeVisible();

  await openItem(en.admin.nav.myDay);
  await expect(staff).toHaveURL(/\/en\/admin\/workspace\/my-day$/);
  await addEntry(staff, 'Order paper for the office');
  await expect(dayEntry(staff, 'Order paper for the office')).toHaveCount(1);
  await expectNoSeriousA11yViolations(staff);
  await openItem(en.admin.nav.notifications);
  await expect(staff).toHaveURL(/\/en\/admin\/workspace\/notifications$/);
  await expect(staff.locator('main h1')).toBeVisible();

  // Arabic on a phone, without sideways scrolling.
  await staff.setViewportSize({ width: 360, height: 740 });
  for (const path of ['chat', 'knowledge', 'my-day']) {
    await staff.goto(`/ar/admin/workspace/${path}`);
    await expect(staff.locator('main h1')).toBeVisible();
    const overflow = await staff.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await staff.setViewportSize({ width: 1280, height: 720 });
  await staff.goto('/en/admin');

  // TC-545, TC-546: closed on the customer host, and no account in the list of customers.
  expect((await customer.request.get('/en/admin/workspace/chat')).status()).toBe(404);
  expect((await staff.request.get(`${adminOrigin}/api/v1/usage/summary`)).status()).toBe(404);
  await openItem(en.admin.nav.accounts);
  await expect(staff.getByTestId('staff-accounts')).not.toContainText('workspace.invalid');
});

test('US-139 TC-509 the platform removes its own AI key', async () => {
  await openItem(en.admin.nav.ai);
  const main = staff.getByTestId('platform-ai-primary');
  await main.getByRole('button', { name: en.admin.ai.remove }).click();
  await staff.getByTestId('platform-ai-dialog').getByRole('button', { name: en.admin.ai.remove }).click();
  const proof = staff.getByTestId('staff-reauth');
  await proof.locator('input[name=password]').fill(PASSWORD);
  await proof.getByRole('button', { name: en.admin.code.use_backup_code }).click();
  await proof.locator('input[name=backupCode]').fill(freshCodes[2]!);
  await proof.getByRole('button', { name: en.admin.security.continue }).click();
  await expect(main).toContainText(en.admin.ai.notConnected);
  await expect(staff.getByRole('heading', { name: en.admin.ai.customersTitle })).toBeVisible();

  // US-158 EC-320: the chat of my workspace stays readable and says what is missing, with the way there.
  await openItem(en.admin.nav.chat);
  await staff
    .locator('main')
    .getByRole('link', { name: /explain sukuk/ })
    .first()
    .click();
  await expect(staff.getByTestId('agent-message')).toHaveCount(1);
  await staff.getByTestId('composer').fill('@Finance and bonds?');
  await staff.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(staff.locator('main a[href$="/admin/ai-connections"]')).toBeVisible();
});

/** Password and a backup code of the new set, as every sensitive step asks. */
async function prove(code: string, value = PASSWORD): Promise<void> {
  const proof = staff.getByTestId('staff-reauth');
  await proof.locator('input[name=password]').fill(value);
  await proof.getByRole('button', { name: en.admin.code.use_backup_code }).click();
  await proof.locator('input[name=backupCode]').fill(code);
  await proof.getByRole('button', { name: en.admin.security.continue }).click();
}

test('US-117 TC-436 TC-438 the platform owner invites a sub-admin and reads it in the audit log', async () => {
  const email = 'mona.e2e@example.test';
  await openItem(en.admin.nav.staff);
  await expect(staff.getByRole('heading', { level: 1 })).toHaveText(en.admin.staff.title);
  const team = staff.getByTestId('staff-team');
  await expect(team).toContainText(E2E.platformOwnerEmail);
  await staff.getByTestId('staff-invite').click();
  const dialog = staff.getByTestId('staff-member-dialog');
  await dialog.locator('input[name=invitee]').fill(email);
  await dialog.locator('select[name=role]').selectOption('operations');
  await expect(dialog.getByRole('checkbox', { name: en.admin.staff.can_errors_view })).toBeChecked();
  await dialog.getByRole('checkbox', { name: en.admin.staff.can_errors_view }).uncheck();
  await dialog.locator('textarea[name=reason]').fill('Helps with the agents');
  await expectNoSeriousA11yViolations(staff);
  await staff.getByTestId('staff-member-next').click();
  await prove(freshCodes[8]!);
  await expect(dialog).toBeHidden();
  const row = team.getByRole('row').filter({ hasText: email });
  await expect(row).toContainText(en.admin.staff.status_invited);
  await expect(row).not.toContainText(en.admin.staff.can_errors_view);
  await expectNoSeriousA11yViolations(staff);

  await openItem(en.admin.nav.audit);
  const log = staff.getByTestId('audit-log');
  await expect(log.getByRole('row').nth(1)).toContainText(en.admin.audit.action_staff_invite);
  await expect(log.getByRole('row').nth(1)).toContainText('Helps with the agents');
  await expect(log).not.toContainText(email);
  await expectNoSeriousA11yViolations(staff);
  await staff
    .getByTestId('audit-filters')
    .getByLabel(en.admin.audit.action, { exact: true })
    .selectOption('account.state_change');
  await expect(staff).toHaveURL(/action=account\.state_change/);
  await expect(log).not.toContainText(en.admin.audit.action_staff_invite);
  await expect(log.getByRole('row').nth(1)).toContainText(en.admin.audit.action_account_state_change);

  // US-188 TC-600 (RULE-198): the rows are remembered, and the page is in the address.
  await staff.getByTestId('audit-filters-clear').click();
  await expect(staff).not.toHaveURL(/action=/);
  await staff.getByTestId('rows-per-page').selectOption('10');
  await expect(log.getByRole('row')).toHaveCount(11);
  const newest = await log.getByRole('row').nth(1).textContent();
  const second = staff.getByTestId('pagination').getByRole('button', { name: 'Page 2', exact: true });
  await second.click();
  await expect(staff).toHaveURL(/page=2/);
  await expect(second).toHaveAttribute('aria-current', 'page');
  await expect(log.getByRole('row').nth(1)).not.toHaveText(newest ?? '');
  await expectNoSeriousA11yViolations(staff);
  await staff.reload();
  await expect(staff.getByTestId('rows-per-page')).toHaveValue('10');
  await expect(second).toHaveAttribute('aria-current', 'page');
  await staff.getByTestId('rows-per-page').selectOption('20');
  await expect(staff).not.toHaveURL(/page=/);
});

test('US-135 TC-496 the platform owner changes the portal password', async () => {
  await (await personMenu()).getByRole('menuitem', { name: en.admin.nav.security }).click();
  await staff.getByRole('button', { name: en.admin.security.changePassword }).click();
  await prove(freshCodes[9]!);
  const form = staff.getByTestId('staff-new-password');
  const next = `${PASSWORD}9`;
  await form.locator('input[name=newPassword]').fill(next);
  await form.locator('input[name=confirmPassword]').fill(next);
  await expectNoSeriousA11yViolations(staff);
  await form.getByRole('button', { name: en.admin.security.savePassword }).click();
  await expect(staff.getByText(en.admin.security.done_password)).toBeVisible();
});

/** A change that needs a reason. */
async function giveReason(reason: string): Promise<void> {
  // A page can hold more than one of these; only the open one counts.
  const dialog = staff.locator('dialog[open][data-testid=reason-dialog]');
  await dialog.locator('textarea[name=reason]').fill(reason);
  await dialog.getByTestId('reason-confirm').click();
  await expect(dialog).toBeHidden();
}

/** RULE-163: plans and their discounts only ask "are you sure". */
async function confirmWithoutReason(): Promise<void> {
  const dialog = staff.locator('dialog[open][data-testid=reason-dialog]');
  await expect(dialog.getByTestId('reason-confirm')).toBeVisible();
  await expect(dialog.locator('textarea')).toHaveCount(0);
  await dialog.getByTestId('reason-confirm').click();
  await expect(dialog).toBeHidden();
}

test('US-116 TC-435 limits of one account: an own number, and an empty field follows the plan again', async () => {
  await openItem(en.admin.nav.accounts);
  await staff.getByTestId('staff-accounts').getByRole('link', { name: CUSTOMER }).click();
  const limits = staff.getByTestId('account-limits');
  await expect(limits.locator('input[name=seats]')).toHaveCount(0); // one person
  const tasks = limits.locator('input[name=activeTasks]');
  await expect(tasks).toHaveValue('');
  await tasks.fill('77');
  await limits.getByRole('button', { name: en.admin.limits.save }).click();
  await giveReason('Asked for more');
  await expect(limits).toContainText(en.admin.limits.done);
  await staff.reload();
  await expect(tasks).toHaveValue('77');
  await expectNoSeriousA11yViolations(staff);
  await tasks.fill('');
  await limits.getByRole('button', { name: en.admin.limits.save }).click();
  await giveReason('Back to the plan');
  await expect(limits).toContainText(en.admin.limits.done);
  await staff.reload();
  await expect(tasks).toHaveValue('');
});

test('US-127 RULE-120 the platform owner gives an account its plan with another last day', async () => {
  const plan = staff.getByTestId('account-plan');
  await plan
    .locator('input[name=lastDay]')
    .fill(new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10));
  await plan.getByRole('button', { name: en.admin.plan.save }).click();
  await giveReason('Bought by bank transfer');
  await expect(plan).toContainText(en.admin.plan.done);
  await expectNoSeriousA11yViolations(staff);
  expect(await auditActions()).toContain('subscription.change');
});

test('US-132 TC-479 the platform owner gives an account an add-on with a price', async () => {
  const addOns = staff.getByTestId('account-add-ons');
  await expect(addOns).toContainText(en.admin.addOns.empty);
  await expect(addOns.getByLabel(en.admin.addOns.forWhom)).toHaveCount(0); // a personal account has one person
  await addOns.locator('input[name=quantity]').fill('200');
  await addOns.locator('input[name=price]').fill('49.50');
  await addOns.getByRole('button', { name: en.admin.addOns.save }).click();
  await expect(staff.getByRole('dialog')).toContainText('200 extra web searches');
  await giveReason('Asked by phone');
  await expect(addOns).toContainText(en.admin.addOns.done);
  const row = addOns
    .getByTestId('add-on-list')
    .getByRole('row')
    .filter({ hasText: '200 extra web searches' });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('49.50');
  await expectNoSeriousA11yViolations(staff);
  expect(await auditActions()).toContain('addon.grant');
});

test('US-116 TC-434 EC-211 a deactivated login is signed out and cannot sign in until it is active again', async () => {
  await openItem(en.admin.nav.accounts);
  await staff.getByRole('link', { name: en.admin.logins.title }).click();
  const person = staff.locator('input[name=person]');
  await person.fill('nobody.e2e@example.test');
  await staff.getByRole('button', { name: en.admin.logins.find, exact: true }).click();
  await expect(staff.getByText(en.admin.logins.nobody)).toBeVisible();
  await person.fill(CUSTOMER);
  await staff.getByRole('button', { name: en.admin.logins.find, exact: true }).click();
  const found = staff.getByTestId('login-found');
  await expect(found).toContainText(CUSTOMER);
  await expectNoSeriousA11yViolations(staff);
  await found.getByRole('button', { name: en.admin.logins.deactivated }).click();
  await giveReason('Lost laptop');
  await expect(staff.getByTestId('login-state')).toHaveText(en.admin.logins.state_deactivated);

  await customer.goto('/en');
  await expect(customer).toHaveURL(/\/sign-in/);
  await customer.locator('input[name=email]').fill(CUSTOMER);
  await customer.locator('input[name=password]').fill(CUSTOMER_PASSWORD);
  await customer.locator('form button[type=submit]').click();
  await expect(customer.getByText(en.errors.LOGIN_DEACTIVATED)).toBeVisible();

  await found.getByRole('button', { name: en.admin.logins.active }).click();
  await giveReason('Found it');
  await expect(staff.getByTestId('login-state')).toHaveText(en.admin.logins.state_active);
});

test('US-123 TC-459 the platform owner opens a customer’s knowledge: a reason, the password and a code', async () => {
  await openItem(en.admin.nav.accounts);
  await staff.getByTestId('staff-accounts').getByRole('link', { name: CUSTOMER }).click();
  await staff.getByRole('link', { name: en.admin.account.knowledge }).click();
  const start = staff.getByTestId('knowledge-start');
  await start.locator('textarea[name=reason]').fill('Support ticket 12');
  await start.getByRole('button', { name: en.admin.knowledge.continue }).click();
  await prove(freshCodes[3]!, `${PASSWORD}9`);
  await expect(staff.getByTestId('knowledge-open')).toContainText(en.admin.knowledge.empty);
  await expectNoSeriousA11yViolations(staff);
  await staff.getByRole('button', { name: en.admin.knowledge.close }).click();
  await expect(start).toBeVisible();
  const actions = await auditActions();
  expect(actions).toContain('knowledge.access_start');
  expect(actions).toContain('knowledge.list');
});

test('US-135 TC-496 EC-251 a forgotten portal password: the e-mailed code and a backup code', async ({
  browser,
}) => {
  await resetEmailCodes(staff);
  const page = await portal(browser);
  await page.goto('/en/admin/sign-in');
  await page.getByRole('link', { name: en.admin.signIn.forgot }).click();
  const address = page.getByTestId('staff-reset-address');
  await address.locator('input[name=email]').fill(E2E.platformOwnerEmail);
  await expectNoSeriousA11yViolations(page);
  await address.locator('button[type=submit]').click();
  await page
    .getByTestId('staff-reset-code')
    .locator('input[name=otp]')
    .fill(await emailedCode(page));
  const last = page.getByTestId('staff-reset-password');
  if (!(await last.isVisible()))
    await page.getByTestId('staff-reset-code').locator('button[type=submit]').click();
  await last.getByRole('button', { name: en.admin.code.use_backup_code }).click();
  await last.locator('input[name=backupCode]').fill(freshCodes[4]!);
  const next = `${PASSWORD}10`;
  await last.locator('input[name=newPassword]').fill(next);
  await last.locator('input[name=confirmPassword]').fill(next);
  await expectNoSeriousA11yViolations(page);
  await last.getByRole('button', { name: en.admin.reset.save }).click();
  await expect(page.getByTestId('staff-reset-done')).toContainText(en.admin.reset.done);
  await page.context().close();
  // Every session ended, also this one.
  await staff.goto('/en/admin/accounts');
  await expect(staff).toHaveURL(/\/admin\/sign-in/);
  await password(staff, next);
  const step = staff.getByTestId('staff-code-step');
  await step.getByRole('button', { name: en.admin.code.use_backup_code }).click();
  await step.locator('input[name=backupCode]').fill(freshCodes[5]!);
  await step.locator('button[type=submit]').click();
  await expect(staff).toHaveURL(/\/admin(\/accounts)?$/);
});

test('NFR-009 the portal in Arabic, and on a 360 px phone without sideways scrolling', async () => {
  await staff.request.post(`${upstreamOrigin}/__test/organization`, {
    data: { email: CUSTOMER, name: ORGANIZATION },
  });
  await staff.setViewportSize({ width: 360, height: 740 });
  await staff.goto('/ar/admin');
  await expect(staff.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(staff.getByRole('heading', { name: ar.admin.dashboard.title })).toBeVisible();
  await expect(staff.getByTestId('staff-dashboard')).toBeVisible();
  await expectNoSeriousA11yViolations(staff);
  await staff.getByTestId('menu-button').click();
  await staff.getByTestId('app-menu').getByRole('link', { name: ar.admin.nav.accounts, exact: true }).click();
  await expect(staff.getByRole('heading', { name: ar.admin.accounts.title })).toBeVisible();
  await expectNoSeriousA11yViolations(staff);
  await staff.getByTestId('staff-accounts').getByRole('link', { name: ORGANIZATION }).click();
  await expect(staff.getByRole('heading', { name: ORGANIZATION })).toBeVisible();
  // RULE-138: there is no plan for an organization yet, so nobody can activate it.
  await expect(staff.getByTestId('account-actions')).toContainText(ar.admin.actions.noPlan);
  await expectNoSeriousA11yViolations(staff);
  // W-C3b: the page runs no text of a customer, and its policy allows only scripts with this request's nonce.
  expect(await staff.evaluate(() => 'pwned' in window)).toBe(false);
  const policy = (await staff.goto(staff.url()))!.headers()['content-security-policy'] ?? '';
  expect(policy).toMatch(/script-src [^;]*'nonce-/);
  expect(policy).not.toMatch(/script-src [^;]*'unsafe-inline'/);
  for (const path of [
    '/ar/admin',
    '/ar/admin/accounts',
    '/ar/admin/ai-connections',
    '/ar/admin/agents',
    '/ar/admin/agents/new',
    '/ar/admin/plans',
    '/ar/admin/plans/new',
    staff.url(),
    '/ar/admin/search-usage',
    '/ar/admin/error-logs',
    `${new URL(staff.url()).pathname}/usage`,
    `${new URL(staff.url()).pathname}/knowledge`,
    '/ar/admin/logins',
    '/ar/admin/staff',
    '/ar/admin/audit-log',
    '/ar/admin/settings',
    '/ar/admin/settings/contact',
    '/ar/admin/settings/channels',
    '/ar/admin/security',
    '/ar/admin/sign-in',
    '/ar/admin/forgot-password',
  ]) {
    await staff.goto(path);
    const overflow = await staff.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test('US-137 US-127 RULE-138 RULE-157 a team plan with totals; the staff see the places and change nothing there', async () => {
  await staff.setViewportSize({ width: 1280, height: 800 });
  const newPlan = async (type: string, name: string) => {
    await staff.goto('/en/admin/plans');
    await staff.getByRole('link', { name: en.admin.plans.new, exact: true }).click();
    const form = staff.getByTestId('plan-form');
    await form
      .locator('label', { hasText: en.admin.plans.accountType })
      .locator('select')
      .first()
      .selectOption(type);
    await form.locator('input[name=nameEn]').fill(name);
    await form.locator('input[name=nameAr]').fill(name);
    return form;
  };
  const create = async (form: Locator) => {
    await expectNoSeriousA11yViolations(staff);
    await form.getByRole('button', { name: en.admin.plans.create }).click();
    await expect(staff).toHaveURL(/\/admin\/plans$/);
  };
  const team = await newPlan('organization', 'Team of two');
  await team.locator('input[name=seatLimit]').fill('2');
  await expect(team).toContainText(en.admin.plans.teamTotalHelp);
  await expect(team.locator('input[name=monthlyTokenLimit]')).toHaveCount(0); // the owner of the team sets it for a person
  await team.locator('input[name=activeTaskLimit]').fill('10');
  await team.locator('input[name=platformSearchMonthlyLimit]').fill('1500');
  await team.getByRole('switch', { name: en.admin.plans.allAgents }).check();
  // US-156 TC-541: a price for a month and a year, and what the year saves.
  await team.locator('input[name=priceMonth]').fill('50');
  await team.locator('input[name=priceYear]').fill('600');
  await expect(team.getByTestId('plan-prices')).toContainText(en.admin.plans.yearSavesNothing);
  await team.locator('input[name=priceYear]').fill('500');
  await expect(team.getByTestId('plan-prices')).toContainText('$100.00 (17%)');
  // US-160 TC-550: a discount from the first day on, a code by the system, and no question for a reason.
  const lastDay = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const offer = team.getByTestId('plan-discount');
  await offer.locator('input[name=percent]').fill('10');
  await offer.locator('input[name=endsOn]').fill(lastDay);
  await offer.locator('select[name=appliesTo]').selectOption('month');
  await expect(team.locator('textarea[name=reason]')).toHaveCount(0);
  await create(team);
  const row = staff.getByRole('row').filter({ hasText: 'Team of two' });
  await expect(row).toContainText('PO-001');
  await expect(row).toContainText('$45.00');

  // US-157 TC-542: 20% off the monthly price for everybody, 30% for this customer; the bigger one counts.
  const giveDiscount = async (percent: string, why?: string) => {
    const panel = staff.getByTestId('discount');
    await panel.locator('input[name=percent]').fill(percent);
    await panel.locator('input[name=endsOn]').fill(lastDay);
    if (!why) await panel.locator('select[name=appliesTo]').selectOption('month');
    await expectNoSeriousA11yViolations(staff);
    await panel.getByRole('button', { name: en.admin.discount.save }).click();
    if (why) await giveReason(why);
    else await confirmWithoutReason();
    await expect(panel).toContainText(en.admin.discount.saved);
  };
  await staff.getByRole('link', { name: 'Team of two' }).click();
  await giveDiscount('20');
  await staff.goto('/en/admin/plans');
  await expect(staff.getByRole('row').filter({ hasText: 'Team of two' })).toContainText('$40.00');

  await staff.goto('/en/admin/accounts');
  await staff.getByTestId('staff-accounts').getByRole('link', { name: ORGANIZATION }).click();
  await giveDiscount('30', 'A good customer');
  await staff.getByRole('button', { name: en.admin.actions.active, exact: true }).click();
  const price = staff.locator('dialog[open]').getByTestId('plan-price');
  await expect(price).toContainText('$35.00');
  await staff.locator('dialog[open] select[name=period]').selectOption('year');
  await expect(price).toContainText('$350.00');
  await staff.keyboard.press('Escape');
  await changeState(en.admin.actions.active, 'Paid by bank transfer', en.admin.actions.now_active);
  await expect(staff.locator('main')).toContainText('$350.00 a year'); // what was agreed
  // US-164 TC-559: visitors see the new plan at once, with the price of a month and a year.
  const visitor = await staff
    .context()
    .browser()!
    .newContext({ storageState: { cookies: [], origins: [] } });
  const prices = await visitor.newPage();
  await prices.goto(new URL('/en/prices', test.info().project.use.baseURL!).href);
  const plan = prices.getByTestId('public-plan').filter({ hasText: 'Team of two' });
  await expect(plan).toContainText('$40.00');
  await expect(plan.locator('s')).toContainText('$50.00');
  await expectNoSeriousA11yViolations(prices, ['dark']);
  await prices.locator('.sp-switch').getByText(en.prices.period_year, { exact: true }).click();
  await expect(plan).toContainText('$500.00');
  await expect(prices.locator('main')).not.toContainText('$350.00'); // the discount of one customer
  // DEV-277: a signed-in customer sees the same plans in the settings.
  const signedIn = await signedInContext(staff.context().browser()!);
  const inside = await signedIn.newPage();
  await inside.goto(new URL('/en/settings/plan/all', test.info().project.use.baseURL!).href);
  const card = inside.getByTestId('settings-plan').filter({ hasText: 'Team of two' });
  await expect(card).toContainText('$40.00');
  await inside.getByRole('radiogroup').getByText(en.prices.period_year, { exact: true }).click();
  await expect(card).toContainText('$500.00');
  await expectNoSeriousA11yViolations(inside);
  await signedIn.close();
  await visitor.close();
  // US-166 TC-562: for life, given by the platform owner.
  const givePlan = staff.getByTestId('account-plan');
  await givePlan.locator('select[name=period]').selectOption('free');
  await expect(givePlan.locator('input[name=lastDay]')).toBeVisible();
  await givePlan.locator('select[name=period]').selectOption('lifetime');
  await expect(givePlan.locator('input[name=lastDay]')).toBeHidden();
  await givePlan.getByRole('button', { name: en.admin.plan.save }).click();
  await giveReason('A partner');
  await expect(givePlan).toContainText(en.admin.plan.done);
  await expect(staff.locator('main')).toContainText(en.price.lifetime);
  const places = staff.getByTestId('account-places');
  const own = places.getByRole('row').filter({ hasText: CUSTOMER });
  await expect(own).toHaveCount(1);
  await expect(places.getByRole('row').filter({ hasText: en.admin.places.state_free })).toHaveCount(1);
  await expect(own).toContainText('0 of 750');
  await expect(own).toContainText('0 of 5');
  await expect(places.getByRole('combobox')).toHaveCount(0);
  // RULE-157: an add-on for one member comes on top of the own part.
  const addOns = staff.getByTestId('account-add-ons');
  await addOns.locator('select[name=kind]').selectOption('tasks');
  await addOns.locator('input[name=quantity]').fill('3');
  await addOns.locator('input[name=price]').fill('0');
  await addOns.locator('select[name=placeId]').selectOption({ label: CUSTOMER });
  await addOns.getByRole('button', { name: en.admin.addOns.save }).click();
  await giveReason('Three more for this person');
  await expect(own).toContainText('0 of 5 + 3');
  await expectNoSeriousA11yViolations(staff);
  await staff.setViewportSize({ width: 360, height: 740 });
  for (const path of [new URL(staff.url()).pathname.replace('/en/', '/ar/'), '/ar/admin/plans']) {
    await staff.goto(path);
    const overflow = await staff.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});
