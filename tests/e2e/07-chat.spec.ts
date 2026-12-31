import { expect, test, type BrowserContext, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { DISCLAIMERS } from '../../src/modules/agents/baseline';
import { BUILTIN_AGENTS } from '../support/builtin-agents';
import { upstreamOrigin } from './support/config';
import { confirmInDialog, expectNoSeriousA11yViolations, signedInContext } from './support/helpers';

/**
 * Slice 3 chat (US-004, US-011..US-017, US-051, US-053, TC-024, TC-157) against the fake stack: replies come
 * from a fake Anthropic stream through the real AI SDK adapter. One shared owner session, run in order.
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

async function newThread(locale: 'en' | 'ar' = 'en'): Promise<string> {
  await page.goto(`/${locale}/chat`);
  await page.getByRole('button', { name: (locale === 'en' ? en : ar).chat.newThread, exact: true }).click();
  await expect(page).toHaveURL(/\/chat\/[0-9a-f-]{36}$/);
  return page.url().split('/').pop()!;
}

async function type(text: string) {
  await page.getByTestId('composer').fill(text);
}

async function send(text: string) {
  await type(text);
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
}

const FINANCE = BUILTIN_AGENTS.find((a) => a.slug === 'finance')!;

const agentMessages = () => page.getByTestId('agent-message');

test('US-013 TC-037 TC-024 US-014 autocomplete, a streamed reply labelled "Finance · role · time", disclaimer', async () => {
  const threadId = await newThread();
  await expectNoSeriousA11yViolations(page);
  const box = page.getByTestId('composer');
  await box.fill('@Fi');
  const options = page.getByTestId('mention-options');
  await expect(options).toContainText('Finance');
  await box.press('Enter');
  await expect(box).toHaveValue('@Fin ');
  await box.pressSequentially('explain sukuk vs bonds');
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();

  const reply = agentMessages().last();
  await expect(reply).toHaveAttribute('data-status', 'complete');
  await expect(reply.getByTestId('message-label')).toContainText('Finance');
  await expect(reply.getByTestId('message-label')).toContainText(FINANCE.roleEn);
  await expect(reply.getByTestId('message-label')).toHaveText(/Finance · .+ · \d{2}:\d{2}/);
  await expect(reply).toContainText('Answer from');
  await expect(reply).toContainText(DISCLAIMERS.finance.en);
  await expect(page.getByTestId('thread-title')).toHaveText('@Fin explain sukuk vs bonds');
  // ADR-017: the server published live events for this thread.
  const res = await page.request.get(`${upstreamOrigin}/__test/broadcasts?topic=thread:${threadId}`);
  expect(((await res.json()) as { count: number }).count).toBeGreaterThan(0);
});

test('US-013 US-014 DEF-031 a key typed straight after choosing a mention stays after the inserted space', async () => {
  await newThread();
  const box = page.getByTestId('composer');
  const options = page.getByTestId('mention-options');
  await box.fill('@Fi');
  await expect(options).toContainText('Finance');
  // Choose with Enter and type "e" in the same browser task, before any animation frame can run (fast typing),
  // then let two frames pass: a caret set one frame late would now jump back in front of the "e".
  await box.evaluate(async (el: HTMLTextAreaElement) => {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await Promise.resolve(); // React commits the discrete keydown update in a microtask
    document.execCommand('insertText', false, 'e');
    for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(() => done(null)));
  });
  await expect(box).toBeFocused();
  await page.keyboard.type('xplain');
  await expect(box).toHaveValue('@Fin explain');

  // Choosing with the mouse keeps the focus in the box and the caret after the space too.
  await box.fill('@Le');
  await options.getByRole('option').first().click();
  await expect(box).toBeFocused();
  await page.keyboard.type('ok');
  await expect(box).toHaveValue('@Legal ok');
});

test('US-013 TC-037 Stop ends the reply and keeps the text so far', async () => {
  await newThread();
  await send('@BA list 20 techniques [[slow]]');
  const reply = agentMessages().last();
  await expect(reply).toContainText('piece3');
  await page.getByTestId('stop').click();
  await expect(reply).toHaveAttribute('data-status', 'stopped');
  await expect(reply.getByTestId('message-status')).toHaveText(en.chat.statusStopped);
  await expect(reply).not.toContainText('piece59');
  await expect(page.getByTestId('stop')).toBeHidden();
});

test('US-004 TC-015 EC-017 a cut reply is kept as incomplete and Retry completes it', async () => {
  await newThread();
  await send('@BA tell me about scope [[cut]]');
  const reply = agentMessages().last();
  await expect(reply).toHaveAttribute('data-status', 'incomplete');
  await expect(reply).toContainText(en.chat.system_AI_REPLY_INCOMPLETE);
  await reply.getByRole('button', { name: en.chat.retry }).click();
  await expect(reply).toHaveAttribute('data-status', 'complete');
  await expect(reply).toContainText('. Done.');
  await expect(agentMessages()).toHaveCount(1);
});

test('US-015 TC-047 EC-004 a new thread without a mention asks who should answer', async () => {
  await newThread();
  await send('hello team');
  const dialog = page.getByRole('dialog', { name: en.chat.pickerTitle });
  await expect(dialog).toBeVisible();
  await expect(agentMessages()).toHaveCount(0);
  await dialog.getByLabel('UX').check();
  await dialog.getByRole('button', { name: en.chat.pickerSend }).click();
  await expect(agentMessages().last().getByTestId('message-label')).toContainText('UX');
  // RULE-002: the follow-up without a mention goes to UX again.
  await send('and the colours?');
  await expect(agentMessages()).toHaveCount(2);
  await expect(agentMessages().last()).toHaveAttribute('data-status', 'complete');
  await expect(agentMessages().last().getByTestId('message-label')).toContainText('UX');
});

test('US-016 TC-050 @team asks for confirmation and Cancel sends nothing', async () => {
  await newThread();
  await send('@team ideas for the launch?');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('8 agents will reply');
  await dialog.getByRole('button', { name: en.chat.cancel }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByTestId('owner-message')).toHaveCount(0);
  await expect(page.getByTestId('composer')).toHaveValue('@team ideas for the launch?');
});

test('US-014 TC-044 an unknown mention: "Did you mean Legal", Finance still replies', async () => {
  await newThread();
  await send('@Lawyer and @Finance check this clause');
  const notices = page.getByTestId('routing-notices');
  await expect(notices).toContainText('“@Lawyer”: agent not found.');
  await expect(notices).toContainText('Legal & Compliance');
  await expect(agentMessages()).toHaveCount(1);
  await expect(agentMessages().first().getByTestId('message-label')).toContainText('Finance');
});

test('US-017 TC-051 Discuss: answers, reviews and one consolidated answer by the first agent', async () => {
  await newThread();
  await type('@BA @PM scope for the MVP?');
  await page.getByLabel(en.chat.discuss).check();
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await expect(agentMessages()).toHaveCount(5, { timeout: 20_000 });
  const last = agentMessages().last();
  await expect(last).toHaveAttribute('data-status', 'complete');
  await expect(last.getByTestId('message-label')).toContainText(`Business Analyst`);
  await expect(last.getByTestId('message-label')).toContainText(en.chat.modeConsolidated);
});

test('US-011 TC-034 US-012 search by content, Trash and restore', async () => {
  await page.goto('/en/chat');
  await page.getByRole('searchbox').fill('sukuk');
  await page.getByRole('button', { name: en.chat.searchButton }).click();
  const list = page.getByTestId('thread-list');
  await expect(list.getByRole('link')).toHaveCount(1);
  await list.getByRole('link').click();
  await page.getByRole('button', { name: en.chat.delete }).click();
  await confirmInDialog(page, en.chat.delete);
  await expect(page).toHaveURL(/\/en\/chat$/);
  await page.getByRole('tab', { name: en.chat.tabTrash }).click();
  const trash = page.getByTestId('trash-list');
  await expect(trash).toContainText('@Fin explain sukuk vs bonds');
  await trash.getByRole('button', { name: en.chat.restore }).first().click();
  await expect(page.getByRole('status')).toHaveText(en.chat.restored);
  await page.getByRole('tab', { name: en.chat.tabActive }).click();
  await expect(page.getByTestId('thread-list')).toContainText('@Fin explain sukuk vs bonds');
});

test('US-050 TC-157 US-051 TC-158 Arabic: RTL paragraphs with LTR links and numbers, Arabic disclaimer', async () => {
  await newThread('ar');
  await page
    .getByTestId('composer')
    .fill('@المالية تطلب ساما تقريرًا سنويًا SAMA عبر https://sama.gov.sa قبل 2026 فما المطلوب؟');
  await page.getByRole('button', { name: ar.chat.send, exact: true }).click();
  const owner = page.getByTestId('owner-message').last();
  const paragraph = owner.locator('p[data-dir]');
  await expect(paragraph).toHaveAttribute('dir', 'rtl');
  await expect(owner.locator('bdi[dir=ltr]', { hasText: 'https://sama.gov.sa' })).toBeVisible();
  await expect(owner.locator('bdi[dir=ltr]', { hasText: '2026' })).toBeVisible();
  const reply = agentMessages().last();
  await expect(reply).toHaveAttribute('data-status', 'complete');
  await expect(reply.getByTestId('message-label')).toContainText('المالية');
  await expect(reply).toContainText(DISCLAIMERS.finance.ar);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expectNoSeriousA11yViolations(page);
});

test('US-050 DEF-054 an answer shows headings, bold words, lists and tables; typed text stays as typed', async () => {
  await newThread();
  await send('@Finance [[format]] a **plan** please');
  await expect(page.getByTestId('owner-message').last()).toContainText('a **plan** please');
  const reply = agentMessages().last();
  await expect(reply).toHaveAttribute('data-status', 'complete');
  await expect(reply.locator('strong', { hasText: 'Title:' })).toBeVisible();
  await expect(reply.getByRole('listitem')).toHaveCount(5);
  await expect(reply.getByRole('cell', { name: '15:00' })).toBeVisible();
  await expect(reply).not.toContainText('**');
  await expect(reply).not.toContainText('##');
  await expectNoSeriousA11yViolations(page);
});

test('US-005 TC-018 DEF-046 a new version of the notice is asked when a message is sent, and in the settings', async () => {
  const oldNotice = () => page.request.post(`${upstreamOrigin}/__test/old-notice`);
  await newThread();
  const threadUrl = page.url();
  await oldNotice();
  await page.goto(threadUrl);
  await send('@Finance explain sukuk vs bonds');
  const dialog = page.getByRole('dialog', { name: en.uploadNotice.title });
  await expect(dialog).toContainText('outside Saudi Arabia');
  await expectNoSeriousA11yViolations(page);
  await dialog.getByRole('button', { name: en.uploadNotice.cancel }).click();
  await expect(page.getByTestId('composer')).toHaveValue('@Finance explain sukuk vs bonds'); // nothing is lost
  await page.getByRole('button', { name: en.chat.send, exact: true }).click();
  await dialog.getByRole('button', { name: en.uploadNotice.accept }).click();
  await expect(agentMessages().last()).toHaveAttribute('data-status', 'complete');

  // The page was open when the notice changed: the refusal leads to the place where it can be accepted.
  await oldNotice();
  await send('@Finance and again');
  await page.getByRole('link', { name: en.chat.aiNoticeLink }).click();
  const due = page.getByTestId('notice-due');
  await expect(due).toHaveCount(2); // the chat provider and the one for speech
  for (const left of [1, 0]) {
    await due.first().getByRole('button', { name: en.aiSettings.noticeRead }).click();
    await page.getByRole('dialog').getByRole('button', { name: en.aiSettings.noticeAccept }).click();
    await expect(due).toHaveCount(left);
  }
});
