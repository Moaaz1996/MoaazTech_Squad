import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import ar from '../../messages/ar.json' with { type: 'json' };
import en from '../../messages/en.json' with { type: 'json' };
import { expectNoSeriousA11yViolations, fakeTurnstile, signedInContext } from './support/helpers';

/** CR-029 (US-159, FR-179, RULE-162): the landing page for visitors who are not signed in. */
test.use({ storageState: { cookies: [], origins: [] } });

const title = (texts: typeof en) => `${texts.landing.hero.title1} ${texts.landing.hero.title2}`;

/** Every text of the page that is no example of an animation, no label and no text for another state. */
async function expectWholePage(page: Page, texts: typeof en) {
  const { how, squad, memory, day, trust, end } = texts.landing;
  for (const text of [
    ...[how.title, how.s1t, how.s2t, how.s3t, how.s4t, how.finalBody],
    ...[squad.title, squad.legalB, squad.techB, memory.title, day.title, day.d1b, day.d5b],
    ...[trust.title, trust.b1, trust.b5, end.title],
  ]) {
    await expect(page.locator('main')).toContainText(text);
  }
}

test('US-159 TC-547 a visitor sees the page, changes the language and starts the sign-up', async ({
  page,
}) => {
  await fakeTurnstile(page);
  await page.goto('/en');
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title(en));
  await expect(page).toHaveTitle(en.landing.metaTitle);
  await page.getByTestId('language-ar').click();
  await expect(page).toHaveURL(/\/ar$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(title(ar));
  await expect(page.locator('footer a[href="/ar/terms"], footer a[href="/ar/privacy"]')).toHaveCount(2);
  await expect(page.getByTestId('landing-contact')).toHaveCount(0); // EC-326: no address is set here
  await expect(page.locator('footer').getByRole('heading')).toHaveText([ar.landing.footer.legal]);
  await page.getByTestId('landing-cta').click();
  await expect(page).toHaveURL(/\/ar\/sign-up$/);
  await page.goto('/en');
  await page.getByTestId('landing-sign-in').click();
  await expect(page).toHaveURL(/\/en\/sign-in$/);
  await page.goto('/en/welcome');
  await expect(page).toHaveURL(/\/en$/);
});

test('US-159 EC-325 with a session that has ended the bare address opens the sign-in', async ({
  page,
  context,
  baseURL,
}) => {
  await context.addCookies([
    { name: '__Host-msq_session', value: 'ended', url: baseURL!.replace('http:', 'https:'), secure: true },
  ]);
  const answer = await page.request.get('/en', {
    maxRedirects: 0,
    headers: { cookie: '__Host-msq_session=ended' },
  });
  expect(answer.status()).toBe(307);
  expect(answer.headers().location).toContain('/en/sign-in');
});

test('US-159 the parts of the page answer to the visitor', async ({ page }) => {
  await page.goto('/en');
  const squad = page.locator('#squad');
  await squad.scrollIntoViewIfNeeded();
  await squad.getByRole('tab', { name: en.landing.squad.legal }).click();
  await expect(squad.getByRole('tabpanel')).toContainText(en.landing.squad.legalB);
  await page.keyboard.press('ArrowRight');
  await expect(squad.getByRole('tab', { name: en.landing.squad.ux, exact: true })).toBeFocused();
  await expect(squad.getByRole('tabpanel')).toContainText(en.landing.squad.uxB);

  const { memory } = en.landing;
  await page.getByRole('button', { name: `Keep: ${memory.m1}` }).click();
  await page.getByRole('button', { name: `Forget: ${memory.m2}` }).click();
  const shelf = page.locator('.ld-shelf');
  await expect(shelf.getByRole('listitem')).toHaveText([memory.m1]);
  await page.getByRole('button', { name: `Keep: ${memory.m3}` }).click();
  await expect(shelf.getByRole('listitem')).toHaveText([memory.m1, memory.m3]);
  await page.getByRole('button', { name: memory.again }).click();
  await expect(shelf).toContainText(memory.shelfEmpty);

  // WCAG 2.2.2: what moves by itself can be stopped.
  const orb = page.locator('.ld-planet').first();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.getByTestId('landing-pause').click();
  await page.waitForTimeout(1500); // an expert may still be on the way back
  const before = await orb.getAttribute('style');
  await page.waitForTimeout(300);
  expect(await orb.getAttribute('style')).toBe(before);
  await page.getByTestId('landing-pause').click();
  await expect.poll(() => orb.getAttribute('style')).not.toBe(before);
});

for (const [lang, texts] of [
  ['en', en],
  ['ar', ar as typeof en],
] as const) {
  test(`US-159 TC-548 EC-324 less movement: everything can be read (${lang})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(`/${lang}`);
    await expectWholePage(page, texts);
    await expect(page.getByTestId('landing-pause')).toHaveCount(0);
    await expectNoSeriousA11yViolations(page, ['dark']);
  });

  test(`US-159 TC-548 NFR-009 with movement the page has no serious accessibility problem (${lang})`, async ({
    page,
  }) => {
    await page.goto(`/${lang}`);
    await expect(page.locator('.landing')).toHaveAttribute('data-motion', 'on');
    await page.waitForTimeout(1800); // the opening has come in
    // Not the shared helper: it asks for less movement, and this is the check of the moving page.
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual(
      [],
    );
  });
}

test('US-159 TC-548 EC-324 without scripts everything can be read', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, locale: 'en-GB' });
  const page = await context.newPage();
  await page.goto('/en');
  await expectWholePage(page, en);
  await expect(page.getByTestId('landing-cta')).toBeVisible();
  await context.close();
});

test('US-159 TC-549 nothing leaves the page, on a computer and on a phone', async ({ page, context }) => {
  const foreign: string[] = [];
  const problems: string[] = [];
  const own = new URL(test.info().project.use.baseURL!).host;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.host !== own) foreign.push(url.href);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/en');
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < height; y += 700) {
      await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
      await page.waitForTimeout(40);
    }
    // No sideways scrolling.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(foreign).toEqual([]);
  expect(problems).toEqual([]);
  expect(await context.cookies()).toEqual([]);
});

test('US-159 TC-552 CR-031 the scenes play by themselves; a press chooses a part; pause stops them', async ({
  page,
}) => {
  const { how, day } = en.landing;
  await page.goto('/en');
  const steps = page.locator('.ld-steps li');
  await page.locator('#how').scrollIntoViewIfNeeded();
  await page.evaluate(() => document.querySelector('#how')!.scrollIntoView({ behavior: 'instant' }));
  await expect(steps.nth(0)).toHaveAttribute('data-now', 'true');
  await expect(steps.nth(1)).toHaveAttribute('data-now', 'true', { timeout: 8000 }); // nobody scrolled
  await page.getByRole('button', { name: how.s4t }).click();
  await expect(steps.nth(3)).toHaveAttribute('data-now', 'true');
  await expect(page.locator('.ld-final')).toHaveCSS('opacity', '1', { timeout: 8000 }); // it goes on from there

  await page.evaluate(() => document.querySelector('#day')!.scrollIntoView({ behavior: 'instant' }));
  const moments = page.getByRole('group', { name: day.label });
  const clock = page.locator('.ld-clock');
  await moments.getByRole('button', { name: day.d3t }).click();
  await expect(clock).toHaveText('13:00');
  await expect(clock).not.toHaveText('13:00', { timeout: 8000 });
  await page.getByTestId('landing-pause').click();
  await moments.getByRole('button', { name: day.d5t }).click();
  await expect(clock).toHaveText('21:00');
  await page.waitForTimeout(6000); // longer than the last picture stands
  await expect(clock).toHaveText('21:00');
});

test('US-159 TC-552 EC-325 the logo of the signed-out pages opens the landing page', async ({ page }) => {
  await fakeTurnstile(page);
  const logo = page.getByRole('link', { name: en.app.home });
  for (const path of [
    '/en/sign-in',
    '/en/sign-up',
    '/en/forgot-password',
    `/en/invitations/${'x'.repeat(43)}`,
  ]) {
    await page.goto(path);
    await logo.click();
    await expect(page.getByTestId('landing-cta')).toBeVisible();
    await expect(page).toHaveURL(/\/en$/);
  }
  // The links inside the page leave the address clean.
  await page.locator('main a[href="#how"]').click();
  await expect(page.locator('#how')).toBeInViewport();
  await page.getByRole('banner').getByRole('link', { name: en.app.home }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  const top = page.getByTestId('landing-top');
  await expect(top).toBeHidden();
  await page.evaluate(() => window.scrollTo({ top: 5000, behavior: 'instant' }));
  await expect(top).toBeVisible();
  await expect(top).toHaveCSS('right', '18px');
  await top.click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(top).toBeHidden();
  await expect(page).toHaveURL(/\/en$/);
  // With the cookie of an ended session the bare address leads to the sign-in; the logo there takes the cookie away.
  const cookie = { cookie: '__Host-msq_session=ended' };
  const signIn = await page.request.get('/en/sign-in', { headers: cookie });
  expect(await signIn.text()).toContain('href="/en/home"');
  const home = await page.request.get('/en/home', { maxRedirects: 0, headers: cookie });
  expect(home.status()).toBe(307);
  expect(home.headers().location).toMatch(/\/en$/);
  expect(home.headers()['set-cookie']).toContain('__Host-msq_session=; Path=/;');
});

test('EC-325 the way of the logo does not end a session that is alive', async ({ browser }) => {
  const context = await signedInContext(browser);
  const home = await context.request.get('/en/home', { maxRedirects: 0 });
  expect(home.status()).toBe(307);
  expect(home.headers()['set-cookie'] ?? '').not.toContain('__Host-msq_session=;');
  await context.close();
});

/** The page fits the width, asks only this app for things, and no address of the API. */
async function expectQuietPage(page: Page, path: string) {
  const asked: string[] = [];
  const own = new URL(test.info().project.use.baseURL!).host;
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && (url.host !== own || url.pathname.startsWith('/api/')))
      asked.push(url.href);
  });
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  return asked;
}

test('US-164 US-165 the header is the same on every public page, also on a phone', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: en.landing.nav.label });
  const { home, prices, demo } = en.landing.nav;
  for (const width of [1440, 360]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/en');
    const places: unknown[] = [];
    for (const [name, address] of [
      [prices, /\/en\/prices$/],
      [demo, /\/en\/demo$/],
      [home, /\/en$/],
    ] as const) {
      await nav.getByRole('link', { name, exact: true }).click();
      await expect(page).toHaveURL(address);
      await expect(nav.getByRole('link')).toHaveText([home, prices, demo]);
      await expect(nav.locator('[aria-current="page"]')).toHaveText(name);
      places.push(await nav.boundingBox());
    }
    expect(places[1]).toEqual(places[0]);
    expect(places[2]).toEqual(places[0]);
  }
});

test('US-164 TC-559 the price page shows the trial and starts the sign-up', async ({ page }) => {
  await fakeTurnstile(page);
  const asked = await expectQuietPage(page, '/ar/prices');
  await expectNoSeriousA11yViolations(page, ['dark']);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/en');
  await page.getByRole('navigation').getByRole('link', { name: en.landing.nav.prices }).click();
  await expect(page).toHaveURL(/\/en\/prices$/);
  await expect(page).toHaveTitle(en.prices.metaTitle);
  const trial = page.getByTestId('public-plan').first();
  await expect(trial).toContainText(en.prices.free);
  await expect(page.locator('main')).toContainText(en.prices.note_keyText);
  await expectNoSeriousA11yViolations(page, ['dark']);
  expect(asked).toEqual([]);
  await page.getByTestId('language-ar').click();
  await expect(page).toHaveURL(/\/ar\/prices$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(ar.prices.title);
  await page.locator('main').getByRole('link', { name: ar.landing.cta }).first().click();
  await expect(page).toHaveURL(/\/ar\/sign-up$/);
});

test('US-165 TC-561 the demo plays recorded conversations and sends nothing', async ({ page }) => {
  const asked = await expectQuietPage(page, '/en/demo');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/en/demo');
  const talk = page.getByTestId('demo-talk');
  for (const key of ['contract', 'budget', 'team', 'memory', 'remind'] as const) {
    const texts = en.demo[key];
    await page.getByTestId(`demo-${key}`).click();
    await expect(talk).toContainText(en.demo.example);
    await expect(talk).toContainText(texts.q1);
    await expect(talk).not.toContainText(texts.a2);
    await page.getByTestId('demo-next').click();
    await expect(talk).toContainText(texts.a2.split('\n')[0]!);
    await expect(page.getByTestId('demo-next')).toHaveCount(0);
  }
  await expect(page.locator('main').getByRole('textbox')).toHaveCount(0);
  expect(asked).toEqual([]);
  expect(await page.context().cookies()).toEqual([]);
  await page.getByTestId('demo-cta').click();
  await expect(page).toHaveURL(/\/en\/sign-up$/);
});

for (const [lang, texts] of [
  ['en', en],
  ['ar', ar as typeof en],
] as const) {
  test(`US-165 TC-561 EC-341 less movement: the whole conversation is there (${lang})`, async ({ page }) => {
    await page.goto(`/${lang}/demo`);
    for (const key of ['team', 'budget'] as const) {
      await page.emulateMedia({ reducedMotion: 'reduce' }); // the check below sets it back
      await page.getByTestId(`demo-${key}`).click();
      const last = texts.demo[key].a2.split('\n')[0]!;
      await expect(page.getByTestId('demo-talk')).toContainText(last);
      await expect(page.getByTestId('demo-next')).toHaveCount(0);
      await expectNoSeriousA11yViolations(page, ['dark']);
    }
  });
}
