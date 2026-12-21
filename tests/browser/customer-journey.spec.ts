import { expect, test, type Page } from '@playwright/test';

const publicOrigin = 'https://tracktoken.example';

function firstWorkload(page: Page) {
  return page.getByRole('group', { name: 'Workload 1', exact: true });
}

async function createReport(page: Page) {
  await page.getByRole('checkbox', { name: /I agree to create a report/ }).check();
  const response = page.waitForResponse(
    response => new URL(response.url()).pathname === '/api/reports' && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Generate report' }).click();
  expect((await response).status()).toBe(201);
  await expect(page).toHaveURL(/\/report\/[A-Za-z0-9_-]{22}$/);
}

test('manual customer journey creates a real report, captures a lead and opens a public share', async ({ page, browser, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('main').getByRole('link', { name: 'Analyze my workload' }).click();
  await expect(page).toHaveURL(/\/calculator$/);
  const workload = firstWorkload(page);
  await workload.getByLabel('Provider', { exact: true }).selectOption('anthropic');
  await workload.getByLabel('Current model').selectOption('claude-sonnet-5.5');
  await workload.getByLabel('Monthly requests').fill('100000');
  await workload.getByLabel('Average input tokens').fill('2000');
  await workload.getByLabel('Average output tokens').fill('300');
  await workload.getByLabel('Task type').selectOption('classification_extraction');
  await workload.getByLabel('Quality requirement').selectOption('good_enough');
  await workload.getByLabel('Repeated input prefix (%)').fill('60');
  await workload.getByLabel('Batch-eligible requests (%)').fill('50');
  await createReport(page);

  // Published Sonnet rates yield $700 baseline, $175 batch, and $127.80 cache savings.
  const summary = page.getByRole('region', { name: 'Cost summary' });
  await expect(summary).toContainText('$700.00');
  await expect(summary).toContainText('$397.20');
  await expect(summary).toContainText('$302.80');
  await expect(summary).toContainText('$3,633.60');
  await expect(page.getByRole('article', { name: /Workload 1/ })).toContainText('The selected plan retains the current model');
  const form = page.getByRole('form', { name: 'Email this report' });
  const email = 'journey@example.com';
  await form.getByLabel('Email address').fill(email);
  await form.getByRole('checkbox').check();
  const saved = page.waitForResponse(
    response => new URL(response.url()).pathname === '/api/leads' && response.request().method() === 'POST',
  );
  await form.getByRole('button', { name: 'Submit request' }).click();
  expect((await saved).status()).toBe(202);
  await expect(page.getByText('Your report email request was received.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Copy report link' }).click();
  const url = new URL(page.url());
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(publicOrigin + url.pathname);
  const visitor = await browser.newContext();
  try {
    const shared = await visitor.newPage();
    await shared.goto(url.href, { waitUntil: 'domcontentloaded' });
    await expect(shared.getByRole('heading', { name: 'Cost optimization report' })).toBeVisible();
    await expect(shared.getByRole('region', { name: 'Cost summary' })).toContainText('$397.20');
    await expect(shared.getByText(email, { exact: false })).toHaveCount(0);
    const image = await shared.request.get(url.href + '/opengraph-image');
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toBe('image/png');
  } finally {
    await visitor.close();
  }
});

test('AI customer journey previews the real intake response before producing a calculated report', async ({ page }) => {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByRole('main').getByRole('link', { name: 'Analyze my workload' }).click();
  await page.getByText('Describe a workload with AI', { exact: true }).click();
  await page.getByLabel('Workload description').fill(
    'We use GPT-6.2 Sol to classify tickets. We send 200,000 requests per month with 800 input tokens and 150 output tokens. 40% is batch eligible.',
  );
  const intake = page.waitForResponse(
    response => new URL(response.url()).pathname === '/api/intake' && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Extract workloads' }).click();
  expect((await intake).status()).toBe(200);
  await expect(page.getByRole('region', { name: 'Extracted workload preview' })).toContainText('Inferred.');
  await page.getByRole('button', { name: 'Replace draft' }).click();
  await page.getByRole('button', { name: 'Replace all workloads' }).click();
  const workload = firstWorkload(page);
  await workload.getByLabel('Quality requirement').selectOption('good_enough');
  await workload.getByLabel('Repeated input prefix (%)').fill('0');
  await workload.getByRole('button', { name: 'Confirm inferred values' }).click();
  await createReport(page);
  const summary = page.getByRole('region', { name: 'Cost summary' });
  await expect(summary).toContainText('$620.00');
  await expect(summary).toContainText('$496.00');
  await expect(summary).toContainText('$124.00');
  await expect(summary).toContainText('$1,488.00');
});

test('primary pages fit narrow and desktop layouts and the keyboard skip link moves focus', async ({ page }) => {
  for (const path of ['/', '/calculator', `/report/${'a'.repeat(22)}`]) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    if (path === '/') {
      for (const target of ['how-it-works', 'methodology', 'data', 'faq']) {
        await expect(page.locator(`a[href="/#${target}"]`)).toHaveCount(1);
        await expect(page.locator(`[id="${target}"]`)).toHaveCount(1);
      }
      await expect(page.getByRole('main').getByRole('link', { name: 'List pricing' }))
        .toHaveAttribute('href', /^https:\/\/platform\.claude\.com\//);
    }
    if (path === '/calculator') await expect(firstWorkload(page)).toBeVisible();
    if (path.startsWith('/report')) await expect(page.getByRole('region', { name: 'Cost summary' })).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    expect(await skip.evaluate(element => getComputedStyle(element).outlineWidth)).toBe('2px');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 850 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});
