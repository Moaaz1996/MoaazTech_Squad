import { expect, test, type Browser, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { upstreamOrigin } from './support/config';
import {
  emailedCode,
  expectNoSeriousA11yViolations,
  fakeTurnstile,
  resetEmailCodes,
} from './support/helpers';

/**
 * CR-020 C2b (US-107, US-108): an organization invites a new person, who joins from the link without an account type
 * (TC-403); what a member sees (RULE-107); the ownership moves and the former owner leaves (TC-411); the page of a login
 * without an account (TC-400); joining again with an existing login; and losing access while working (TC-399). Everyone
 * here is new; the shared owner is not touched.
 */
test.describe.configure({ mode: 'serial' });

const PASSWORD = ['E2e', '-', 'Huda', '7', 'Pass'].join('');
const ORGANIZATION = 'مكتب هدى & Partners';
const HUDA = 'huda.e2e@example.test';
const ALI = 'ali.e2e@example.test';
let huda: Page;
let ali: Page;

const fill = (text: string, values: Record<string, string>) =>
  text.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);

async function person(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await fakeTurnstile(page);
  return page;
}

/** The path of the newest invitation link e-mailed to this address. */
async function invitationLink(page: Page, to: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(async () => {
      const res = await page.request.get(`${upstreamOrigin}/__test/mail?to=${encodeURIComponent(to)}`);
      const { text } = res.ok() ? ((await res.json()) as { text: string }) : { text: '' };
      link = /\/(?:en|ar)\/invitations\/[A-Za-z0-9_-]+/.exec(text)?.[0];
      return link !== undefined;
    })
    .toBe(true);
  return link!;
}

async function signUp(page: Page, email: string): Promise<void> {
  const form = page.getByTestId('sign-up-form');
  await form.locator('input[name=email]').fill(email);
  await form.locator('input[name=newPassword]').fill(PASSWORD);
  await form.locator('input[name=confirmPassword]').fill(PASSWORD);
  await form.locator('input[name=acceptTerms]').check();
  await form.locator('button[type=submit]').click();
  await page
    .getByTestId('sign-up-code')
    .locator('input[name=otp]')
    .fill(await emailedCode(page));
}

const account = (page: Page) => page.getByTestId('profile-button-account');
const row = (page: Page, email: string) =>
  page.getByTestId('member-list').getByRole('row').filter({ hasText: email });

test.beforeAll(async ({ browser }) => {
  huda = await person(browser);
  ali = await person(browser);
});
test.afterAll(async () => {
  await huda.context().close();
  await ali.context().close();
});

test('US-107 TC-403 the owner invites; the account waiting for activation cannot (RULE-132)', async () => {
  await resetEmailCodes(huda);
  await huda.goto('/en/sign-up');
  await signUp(huda, HUDA);
  await expect(account(huda)).toHaveText(en.accounts.individual);
  await huda.request.post(`${upstreamOrigin}/__test/organization`, {
    data: { email: HUDA, name: ORGANIZATION, instead: true },
  });
  await huda.reload();
  await expect(account(huda)).toHaveText(ORGANIZATION);
  await huda.goto('/en/settings/members');
  await expect(huda.getByText(en.members.readOnly)).toBeVisible();
  await huda.request.post(`${upstreamOrigin}/__test/activate`, { data: { organization: ORGANIZATION } });

  await huda.goto('/en');
  await huda.getByTestId('profile-button').click();
  await huda.getByRole('menuitem', { name: en.members.menu }).click();
  await expect(huda).toHaveURL(/\/en\/settings\/members$/);
  await expect(huda.getByTestId('seats-used')).toHaveText(fill(en.members.seats, { used: '1', limit: '5' }));
  const invite = huda.getByTestId('invite-form');
  await invite.getByLabel(en.members.email).fill('not an address');
  await invite.getByRole('button', { name: en.members.invite }).click();
  await expect(invite.getByRole('alert')).toHaveText(en.members.emailInvalid);
  await invite.getByLabel(en.members.email).fill(ALI);
  await invite.getByRole('button', { name: en.members.invite }).click();
  await expect(huda.getByTestId('invitation-list')).toContainText(ALI);
  await expect(huda.getByTestId('seats-used')).toHaveText(fill(en.members.seats, { used: '2', limit: '5' }));
  await expectNoSeriousA11yViolations(huda);
});

test('US-107 TC-404 TC-406 the old link ends when a new one is sent; another address cannot use it', async () => {
  const first = await invitationLink(ali, ALI);
  await huda
    .getByTestId('invitation-list')
    .getByRole('button', { name: `${en.members.resend} ${ALI}` })
    .click();
  await expect.poll(() => invitationLink(ali, ALI)).not.toBe(first);
  await ali.goto(first);
  await expect(ali.getByRole('heading', { name: en.invitation.invalidTitle })).toBeVisible();
  const second = await invitationLink(ali, ALI);
  await huda.goto(second);
  await expect(huda.getByRole('alert').filter({ hasText: 'a***@e***.test' })).toBeVisible();
  await expect(huda.getByTestId('invitation-accept')).toHaveCount(0);
  await expectNoSeriousA11yViolations(huda);
});

test('US-107 TC-403 a new person joins from the link; no account type is asked', async () => {
  const link = await invitationLink(ali, ALI);
  const answer = await ali.goto(link);
  expect(answer!.headers()['referrer-policy']).toBe('no-referrer');
  await expect(ali.getByTestId('invitation-page')).toContainText(ORGANIZATION);
  await expect(ali.getByTestId('invitation-until')).toBeVisible();
  await expectNoSeriousA11yViolations(ali);
  await ali.getByTestId('invitation-sign-up').click();
  await expect(ali).toHaveURL(/\/en\/sign-up$/); // the token is in no other address
  await expect(ali.getByTestId('sign-up-invited')).toContainText(ORGANIZATION);
  await expectNoSeriousA11yViolations(ali);
  await signUp(ali, ALI);
  await expect(ali).toHaveURL(/\/en$/);
  await expect(account(ali)).toHaveText(ORGANIZATION);
  await expect(ali.getByTestId('account-waiting')).toHaveCount(0);
});

test('US-108 TC-402 RULE-107 a member sees neither the people nor the pages of the admins', async () => {
  const nav = ali.locator('#app-nav');
  await expect(nav.getByRole('link', { name: en.nav.agents })).toBeVisible();
  await ali.goto('/en/settings');
  await expect(ali.getByTestId('section-tabs').getByRole('link')).toHaveText([
    en.settingsTabs.general,
    en.settingsTabs.members,
    en.settingsTabs.apps,
    en.settingsTabs.privacy,
    en.settingsTabs.trash,
  ]);
  for (const page of ['usage', 'settings/ai', 'settings/activity']) {
    await ali.goto(`/en/${page}`);
    await expect(ali, page).toHaveURL(/\/en$/);
  }
  await ali.goto('/en/agents');
  await expect(ali.getByTestId('agent-list').getByRole('listitem').first()).toBeVisible();
  await expect(ali.getByTestId('agent-list').getByRole('button')).toHaveCount(0);
  await ali.goto('/en/knowledge');
  // RULE-158: everybody has own knowledge.
  await expect(ali.getByTestId('tab-suggestions')).toBeVisible();
  await expect(ali.getByTestId('upload-knowledge')).toHaveCount(1);
  await ali.goto('/en/settings/privacy');
  await expect(ali.getByTestId('export-request')).toBeVisible();
  await expect(ali.getByTestId('delete-start')).toHaveCount(0);
  await ali.goto('/en/settings/members');
  await expect(ali.getByTestId('leave')).toBeVisible();
  await expect(ali.getByTestId('member-list')).toHaveCount(0);
  await expect(ali.getByTestId('invite-form')).toHaveCount(0);

  // The member's own time zone; the account's daily report is not part of the form.
  await ali.goto('/en/settings');
  await expect(ali.locator('#reportTime')).toHaveCount(0);
  await ali.locator('#timeZone').selectOption('Europe/Berlin');
  await ali.getByRole('button', { name: en.settings.save, exact: true }).last().click();
  await expect(ali.getByText(en.settings.saved)).toBeVisible();
  await expectNoSeriousA11yViolations(ali);
});

test('US-154 TC-535 RULE-157 the owner divides the limits of the team; the member sees the own part', async () => {
  await huda.goto('/en/settings/members');
  await expect(huda.getByTestId('team-totals')).toContainText('1,500 web searches a month (0 used)');
  await expect(row(huda, ALI)).toContainText('0 of 300 web searches this month');
  await row(huda, ALI)
    .getByRole('button', { name: new RegExp(`^${en.members.changeLimits}`) })
    .click();
  const dialog = huda.getByTestId('member-limits');
  const searches = dialog.locator('input[name=searchPart]');
  await searches.fill('600');
  await expect(dialog).toContainText('Each of the 4 other equal places then gets about 225.');
  await searches.fill('1600');
  await expect(dialog).toContainText('Too much. You can give at most 1,500.');
  await dialog.getByRole('button', { name: en.members.limitsSave }).click();
  await expect(dialog.getByRole('alert')).toContainText('at most 1500');
  await searches.fill('600');
  await dialog.locator('input[name=tokenLimit]').fill('5000');
  await expectNoSeriousA11yViolations(huda);
  await dialog.getByRole('button', { name: en.members.limitsSave }).click();
  await expect(huda.getByText(en.members.limitsSaved)).toBeVisible();
  await expect(row(huda, ALI)).toContainText('0 of 600 web searches this month');
  await expect(row(huda, HUDA)).toContainText('0 of 225 web searches this month');
  await huda.goto('/en/usage');
  await expect(huda.getByTestId('usage-searches')).toHaveText('0 of 1,500 used');
  await expectNoSeriousA11yViolations(huda);

  await ali.goto('/en/settings/members');
  await expect(ali.getByTestId('my-place')).toContainText('0 of 600 web searches this month');
  await expect(ali.getByTestId('my-place')).toContainText('of 5,000 AI tokens this month');
  await expect(ali.getByTestId('team-totals')).toHaveCount(0);
  await expect(ali.getByRole('button', { name: new RegExp(en.members.changeLimits) })).toHaveCount(0);
  await expectNoSeriousA11yViolations(ali);
});

test('US-155 TC-538 RULE-158 knowledge is for its owner alone until it is shared by hand', async () => {
  const items = (page: Page) => page.getByTestId('kb-items').getByRole('listitem');
  const fee = (page: Page) => items(page).filter({ hasText: 'The bank fee is 25 SAR.' });
  await ali.goto('/en/knowledge/items');
  await ali.getByTestId('kb-add-open').click();
  const add = ali.getByTestId('item-sharing');
  await expect(add.getByRole('radio', { name: en.sharing.private })).toBeChecked();
  await ali.getByTestId('kb-body').fill('The bank fee is 25 SAR.');
  await ali.getByTestId('item-access').getByRole('radio', { name: en.access.chosenAgents }).check();
  await ali.getByTestId('item-access').getByRole('checkbox', { name: 'Finance' }).check();
  await ali.getByRole('button', { name: en.kb.add, exact: true }).click();
  await expect(fee(ali).getByTestId('sharing-chip')).toHaveText(en.sharing.chipPrivate);
  // That nobody else can read it is a row rule of the database; this test stack has no row rules, so
  // own-knowledge.test.ts proves it (TC-538).
  await huda.goto('/en/knowledge/items');

  await fee(ali).getByTestId('share').click();
  const dialog = ali.getByTestId('sharing-dialog');
  await dialog.getByRole('radio', { name: en.sharing.members }).check();
  await expect(dialog.getByTestId('save-sharing')).toBeDisabled();
  await dialog.getByRole('checkbox').first().check();
  await expectNoSeriousA11yViolations(ali);
  await dialog.getByTestId('save-sharing').click();
  await expect(fee(ali).getByTestId('sharing-chip')).toHaveText('Shared with 1 member');
  await fee(ali).getByTestId('share').click();
  await dialog.getByRole('radio', { name: en.sharing.account }).check();
  await dialog.getByTestId('save-sharing').click();
  await expect(fee(ali).getByTestId('sharing-chip')).toHaveText(en.sharing.chipAccount);

  // The owner of the team sees whose it is, cannot edit it, and can stop it.
  await huda.reload();
  await expect(fee(huda).getByTestId('sharing-chip')).toContainText('From');
  await expect(fee(huda).getByRole('button', { name: en.kb.edit })).toHaveCount(0);
  await fee(huda).getByRole('button', { name: en.sharing.stop }).click();
  await expect(huda.getByTestId('sharing-dialog')).toContainText(en.sharing.stopHelp);
  await expectNoSeriousA11yViolations(huda);
  await huda.getByTestId('save-sharing').click();
  await expect(huda.getByTestId('sharing-dialog')).toHaveCount(0);
  await ali.reload();
  await expect(fee(ali).getByTestId('sharing-chip')).toHaveText(en.sharing.chipPrivate);

  await ali.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/ar/knowledge', '/ar/knowledge/items']) {
    await ali.goto(path);
    if (path.endsWith('items')) await ali.getByTestId('kb-add-open').click();
    await expect(ali.getByRole('radio', { name: ar.sharing.private })).toBeChecked();
    const overflow = await ali.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await ali.setViewportSize({ width: 1280, height: 800 });
});

test('US-154 TC-537 RULE-114 an agent for chosen members only, then for everyone again', async () => {
  await huda.goto('/en/agents');
  const finance = (page: Page) => page.locator('[data-slug=finance]');
  await finance(huda).getByRole('link').click();
  const form = huda.getByTestId('agent-availability');
  await form.getByRole('radio', { name: en.agents.availability.chosen }).check();
  await form.getByRole('button', { name: en.agents.availability.save }).click();
  await expect(form.getByRole('alert')).toHaveText(en.agents.availability.needOne);
  await form.getByRole('checkbox').first().check();
  await expectNoSeriousA11yViolations(huda);
  await form.getByRole('button', { name: en.agents.availability.save }).click();
  await expect(huda.getByText(en.agents.availability.saved, { exact: true })).toBeVisible();
  await huda.goto('/en/agents');
  await expect(finance(huda)).toContainText(en.agents.onlyChosenMembers);
  await ali.goto('/en/agents');
  await expect(ali.locator('[data-slug=legal]')).toBeVisible();
  await expect(finance(ali)).toHaveCount(0);

  // TC-539 (EC-312): Ali's knowledge for Finance is kept, and Ali is asked once.
  await ali.goto('/en/knowledge/items');
  const lost = ali.getByTestId('lost-knowledge');
  await expect(lost).toContainText('Finance is not available any more. Keep its knowledge or delete it?');
  await expectNoSeriousA11yViolations(ali);
  await lost.getByRole('button', { name: en.sharing.keep }).click();
  await expect(lost).toHaveCount(0);
  await expect(ali.getByTestId('kb-items')).toContainText(en.sharing.gone);
  await ali.goto('/en/agents');

  await huda.setViewportSize({ width: 360, height: 740 });
  for (const path of ['/ar/settings/members', '/ar/agents']) {
    await huda.goto(path);
    const overflow = await huda.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
  await huda.setViewportSize({ width: 1280, height: 800 });
  await huda.goto('/en/agents');
  await finance(huda).getByRole('link').click();
  await form.getByRole('radio', { name: en.agents.availability.all }).check();
  await form.getByRole('button', { name: en.agents.availability.save }).click();
  await expect(huda.getByText(en.agents.availability.saved, { exact: true })).toBeVisible();
  await ali.reload();
  await expect(finance(ali)).toBeVisible();
});

test('US-125 TC-464 RULE-131 the web search of an agent: off, and on again', async () => {
  await huda.goto('/en/agents');
  await huda.locator('[data-slug=finance]').getByRole('link').click();
  const form = huda.getByTestId('agent-web-search');
  await expect(form.getByRole('radio', { name: en.agents.webSearch.auto })).toBeChecked();
  await expect(huda.getByTestId('agent-web-search-now')).toHaveText(en.agents.webSearch.now_platform);
  await expect(form.getByRole('radio', { name: en.agents.webSearch.provider })).toBeDisabled();
  await expectNoSeriousA11yViolations(huda);
  await form.getByRole('radio', { name: en.agents.webSearch.off, exact: true }).check();
  await form.getByRole('button', { name: en.agents.webSearch.save }).click();
  await expect(huda.getByTestId('agent-web-search-now')).toHaveText(en.agents.webSearch.now_off);
  await form.getByRole('radio', { name: en.agents.webSearch.auto }).check();
  await form.getByRole('button', { name: en.agents.webSearch.save }).click();
  await expect(huda.getByTestId('agent-web-search-now')).toHaveText(en.agents.webSearch.now_platform);
});

test('US-108 TC-411 TC-412 the owner cannot just leave; the ownership moves to an admin who accepts', async () => {
  await huda.goto('/en/settings/members');
  const leave = huda.getByTestId('leave');
  await leave.getByRole('button', { name: en.members.leave }).click();
  await expect(leave.getByRole('alert')).toHaveText(en.errors.OWNER_MUST_TRANSFER);

  await expect(row(huda, ALI).getByRole('button', { name: en.members.transferTo })).toHaveCount(0); // not an admin
  await row(huda, ALI).getByRole('combobox').selectOption('admin');
  await expect(huda.getByText(en.members.roleSaved)).toBeVisible();
  await row(huda, ALI)
    .getByRole('button', { name: `${en.members.transferTo} ${ALI}` })
    .click();
  const dialog = huda.getByTestId('offer-ownership');
  await resetEmailCodes(huda);
  await dialog.locator('input[name=password]').fill(PASSWORD);
  await dialog.getByTestId('reauth-email-me').click();
  await dialog.locator('input[name=otp]').fill(await emailedCode(huda));
  await expect(huda.getByTestId('ownership-offer')).toContainText(ALI);
  await expectNoSeriousA11yViolations(huda);

  await ali.goto('/ar/settings/members');
  await expect(ali.getByTestId('ownership-offer')).toContainText(HUDA);
  await expectNoSeriousA11yViolations(ali);
  await ali.getByTestId('ownership-offer').getByRole('button', { name: ar.members.accept }).click();
  const accept = ali.getByRole('alertdialog');
  await accept.getByRole('button', { name: ar.members.accept }).click();
  await expect(ali.getByTestId('ownership-offer')).toHaveCount(0);
  await expect(row(ali, ALI)).toContainText(ar.accounts.role.owner);
  await expect(row(ali, HUDA).getByRole('combobox')).toHaveValue('admin');
});

test('US-108 TC-400 TC-410 the former owner leaves and has no account; the page offers to create one', async () => {
  await huda.goto('/en/settings/members');
  await huda.getByTestId('leave').getByRole('button', { name: en.members.leave }).click();
  await huda.getByRole('alertdialog').getByRole('button', { name: en.members.leave }).click();
  await expect(huda).toHaveURL(/\/en\/choose-account$/);
  await expect(huda.getByRole('heading', { level: 1 })).toHaveText(en.chooseAccount.noneTitle);
  await expect(huda.getByTestId('pending-invitations')).toHaveCount(0);
  await huda.goto('/en/chat'); // no page of an account opens
  await expect(huda).toHaveURL(/\/en\/choose-account$/);

  await ali.goto('/en/settings/members');
  const invite = ali.getByTestId('invite-form');
  await invite.getByLabel(en.members.email).fill(HUDA);
  await invite.getByRole('button', { name: en.members.invite }).click();
  await expect(ali.getByTestId('invitation-list')).toContainText(HUDA);
  await huda.reload();
  await expect(huda.getByTestId('pending-invitations')).toContainText(ORGANIZATION);
  await expectNoSeriousA11yViolations(huda);
});

test('US-107 TC-403 a person with a login signs in from the link and accepts', async () => {
  const link = await invitationLink(huda, HUDA);
  await huda.getByTestId('choose-sign-out').click();
  await expect(huda).toHaveURL(/\/en\/sign-in$/);
  await huda.goto(link);
  await huda.getByTestId('invitation-sign-in').click();
  await expect(huda.getByRole('status').filter({ hasText: ORGANIZATION })).toBeVisible();
  await resetEmailCodes(huda);
  await huda.locator('#email').fill(HUDA);
  await huda.locator('#password').fill(PASSWORD);
  await huda.locator('form button[type=submit]').click();
  await huda.locator('#mfa-code').fill(await emailedCode(huda));
  await expect(huda).toHaveURL(/\/invitations\//);
  await huda.getByTestId('invitation-accept').click();
  await expect(huda).toHaveURL(/\/en$/);
  await expect(account(huda)).toHaveText(ORGANIZATION);
  await huda.goto(link); // used once
  await expect(huda.getByTestId('invitation-invalid')).toBeVisible();
});

test('US-108 TC-399 EC-185 a person removed while working is told so and offered the other accounts', async () => {
  // Another account to go to, then back to the organization.
  await huda.goto('/en/accounts/new');
  await expect(huda.getByTestId('new-account-form')).toContainText('no free trial');
  await expectNoSeriousA11yViolations(huda);
  await huda.getByRole('button', { name: en.newAccount.submit }).click();
  await expect(account(huda)).toHaveText(en.accounts.individual);
  await huda.getByTestId('profile-button').click();
  await huda.getByTestId('account-list').getByRole('menuitemradio', { name: ORGANIZATION }).click();
  await expect(account(huda)).toHaveText(ORGANIZATION);

  await ali.goto('/en/settings/members');
  await row(ali, HUDA)
    .getByRole('button', { name: `${en.members.remove} ${HUDA}` })
    .click();
  await ali.getByRole('alertdialog').getByRole('button', { name: en.members.remove }).click();
  await expect(row(ali, HUDA)).toHaveCount(0);

  await huda.locator('#app-nav').getByRole('link', { name: en.nav.chat }).click();
  await expect(huda).toHaveURL(/\/en\/choose-account$/);
  await expect(huda.getByText(fill(en.chooseAccount.ended, { account: ORGANIZATION }))).toBeVisible();
  await expectNoSeriousA11yViolations(huda);
  await huda.getByTestId('account-choices').getByRole('button').click();
  await expect(account(huda)).toHaveText(en.accounts.individual);
  // TC-401: an individual account has no members.
  await huda.getByTestId('profile-button').click();
  await expect(huda.getByRole('menuitem', { name: en.members.menu })).toHaveCount(0);
  await huda.goto('/en/settings/members');
  await expect(huda).toHaveURL(/\/en\/settings$/);
});

/** The phrase, the password and an e-mailed code in the panel "Delete …" (API-007, API-144, API-165). */
async function confirmDeletion(page: Page, panel: 'delete-account' | 'delete-login', phrase: string) {
  const box = page.getByTestId(panel);
  await box.getByRole('button').click();
  await expectNoSeriousA11yViolations(page);
  await box.locator('input[name=phrase]').fill(phrase);
  await box.getByRole('button', { name: en.deletion.continue }).click();
  await resetEmailCodes(page);
  const proof = page.getByTestId('delete-reauth');
  await proof.locator('input[name=password]').fill(PASSWORD);
  await proof.getByTestId('reauth-email-me').click();
  await proof.locator('input[name=otp]').fill(await emailedCode(page));
}

test('US-115 TC-427 TC-428 the owner deletes the organization and restores it', async () => {
  await ali.goto('/en/settings/privacy');
  await confirmDeletion(ali, 'delete-account', ORGANIZATION);
  await expect(ali).toHaveURL(/\/en\/deletion$/);
  await expect(ali.getByRole('heading', { level: 1 })).toHaveText(
    fill(en.deletion.organizationTitle, { organization: ORGANIZATION }),
  );
  await expectNoSeriousA11yViolations(ali);
  await ali.goto('/ar/chat'); // every page leads here until it is restored
  await expect(ali).toHaveURL(/\/ar\/deletion$/);
  await expectNoSeriousA11yViolations(ali);
  await ali.getByTestId('restore').click();
  await expect(ali).toHaveURL(/\/ar$/);
  await expect(account(ali)).toHaveText(ORGANIZATION);
});

test('US-115 TC-430 a person deletes the login, signs in again and restores it', async () => {
  await huda.goto('/en/settings/privacy');
  await confirmDeletion(huda, 'delete-login', en.deletion.login.phrase);
  await expect(huda.getByTestId('login-deleted')).toBeVisible();
  await huda.getByRole('button', { name: en.deletion.toSignIn }).click();
  await expect(huda).toHaveURL(/\/en\/sign-in$/);
  await resetEmailCodes(huda);
  await huda.locator('#email').fill(HUDA);
  await huda.locator('#password').fill(PASSWORD);
  await huda.locator('form button[type=submit]').click();
  await huda.locator('#mfa-code').fill(await emailedCode(huda));
  await expect(huda).toHaveURL(/\/en\/deletion$/);
  await expect(huda.getByRole('heading', { level: 1 })).toHaveText(en.deletion.loginTitle);
  await expectNoSeriousA11yViolations(huda);
  await huda.getByTestId('restore').click();
  await expect(account(huda)).toHaveText(en.accounts.individual);
});
