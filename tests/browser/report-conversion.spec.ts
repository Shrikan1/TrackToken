import { expect, test } from '@playwright/test';

const approvedPath = `/report/${'a'.repeat(22)}`;
const zeroPath = `/report/${'b'.repeat(22)}`;
const canonical = 'https://tracktoken.example' + approvedPath;

test('chooses the report CTA at the exact technical savings thresholds', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 850 });
  const cases = [
    [zeroPath, 'Tell me about price drops'],
    [`/report/${'e'.repeat(22)}`, 'Tell me about price drops'],
    [`/report/${'f'.repeat(22)}`, 'Email this report'],
    [`/report/${'g'.repeat(22)}`, 'Email this report'],
    [`/report/${'h'.repeat(22)}`, 'Request a Meterline call'],
  ];
  for (const [path, label] of cases) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    const link = page.getByRole('complementary', { name: 'Report next step' }).getByRole('link', { name: label, exact: true });
    await expect(link).toHaveAttribute('href', '#report-contact');
    await expect(page.getByRole('form', { name: label, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
});

test('requires explicit consent per intent and records contact requests without repeating them or retaining PII', async ({ page }) => {
  const requests: unknown[] = [];
  let release = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/leads', async route => {
    expect(route.request().method()).toBe('POST');
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) await hold;
    await route.fulfill({ status: 202, json: { data: { status: 'received', reportPath: approvedPath } } });
  });
  try {
    await page.goto(approvedPath);
    const region = page.getByRole('region', { name: 'Report contact options' });
    const call = region.getByRole('form', { name: 'Request a Meterline call' });
    const submit = call.getByRole('button', { name: 'Submit request' });
    const email = call.getByLabel('Email address');
    await submit.click();
    await expect(email).toBeFocused();
    expect(requests).toHaveLength(0);
    await email.fill('Private@Example.COM');
    await call.getByLabel('Company (optional)').fill('Private Co');
    await call.getByLabel('Professional role (optional)').fill('FinOps Lead');
    await call.getByLabel('Monthly LLM spend in USD (optional)').selectOption('1000_to_4999');
    await submit.click();
    await expect(call.getByRole('checkbox')).toBeFocused();
    expect(requests).toHaveLength(0);
    await call.getByRole('checkbox').check();
    await region.getByRole('button', { name: 'Email this report' }).click();
    await expect(region.getByRole('checkbox')).not.toBeChecked();
    await region.getByRole('button', { name: 'Request a Meterline call' }).click();
    await expect(call.getByRole('checkbox')).not.toBeChecked();
    await call.getByRole('checkbox').check();
    await submit.click();
    await expect.poll(() => requests.length).toBe(1);
    await expect(call.getByRole('button', { name: 'Submitting request…' })).toHaveAttribute('aria-disabled', 'true');
    await call.evaluate(form => {
      if (form instanceof HTMLFormElement) form.requestSubmit();
    });
    release();
    const receipt = region.getByText('Your interest in a Meterline call was recorded.');
    await expect(receipt).toBeFocused();
    expect(requests).toEqual([{
      reportSlug: 'a'.repeat(22), email: 'private@example.com', company: 'Private Co', role: 'FinOps Lead',
      spendBand: '1000_to_4999', consent: true, intent: 'request_call',
    }]);
    await region.getByRole('button', { name: 'Email this report' }).click();
    const emailForm = region.getByRole('form', { name: 'Email this report' });
    await expect(emailForm.getByLabel('Email address')).toHaveValue('');
    await emailForm.getByLabel('Email address').fill('another@example.com');
    await emailForm.getByRole('checkbox').check();
    await emailForm.getByRole('button', { name: 'Submit request' }).click();
    await expect(region.getByText('Your report email request was received.', { exact: false })).toBeVisible();
    expect(requests[1]).toMatchObject({ intent: 'save_report', consent: true });
    expect(page.url()).toMatch(/\/report\/a+$/);
    const storage = await page.evaluate(() => JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage } }));
    expect(storage).not.toMatch(/private@example\.com|Private Co|FinOps Lead|another@example\.com/i);
  } finally {
    release();
  }
});

test('preserves price-alert input through rate limits and network failures', async ({ page }) => {
  let calls = 0;
  await page.route('**/api/leads', async route => {
    calls++;
    if (calls === 1) return route.fulfill({ status: 429, headers: { 'Retry-After': '2' }, json: { error: { code: 'LEAD_RATE_LIMITED' } } });
    if (calls === 2) return route.abort('failed');
    return route.fulfill({ status: 202, json: { data: { status: 'received', reportPath: zeroPath } } });
  });
  await page.goto(zeroPath);
  const form = page.getByRole('form', { name: 'Tell me about price drops' });
  await form.getByLabel('Email address').fill('interest@example.com');
  await form.getByRole('checkbox').check();
  const submit = form.getByRole('button', { name: 'Submit request' });
  await submit.click();
  await expect(form.getByText('Too many contact requests.', { exact: false })).toBeVisible();
  await expect(submit).toHaveAttribute('aria-disabled', 'true');
  await expect(submit).not.toHaveAttribute('aria-disabled', 'true');
  expect(calls).toBe(1);
  await submit.click();
  await expect(form.getByText('The request did not finish.', { exact: false })).toBeVisible();
  await expect(form.getByLabel('Email address')).toHaveValue('interest@example.com');
  await submit.click();
  await expect(page.getByText('Your interest in price-drop updates was recorded.')).toBeVisible();
  expect(calls).toBe(3);
});

test('copies a clean public URL and provides a selectable fallback when the clipboard is blocked', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(approvedPath + '?tracking=drop-this#cost-summary-title');
  await page.getByRole('button', { name: 'Copy report link' }).click();
  await expect(page.getByText('Report link copied.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(canonical);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: () => Promise.reject(new Error('Clipboard blocked')) },
    });
  });
  await page.reload();
  await page.getByRole('button', { name: 'Copy report link' }).click();
  const fallback = page.getByLabel('Public report link');
  await expect(fallback).toHaveValue(canonical);
  await expect(fallback).toBeFocused();
  expect(await fallback.evaluate(element => element instanceof HTMLInputElement && element.selectionEnd === element.value.length)).toBe(true);
});

test('publishes public report and social metadata and serves the same report-specific PNG for both cards', async ({ request }) => {
  const crawler = await request.get(approvedPath, { headers: { 'User-Agent': 'Twitterbot/1.0' } });
  expect(crawler.status()).toBe(200);
  const html = await crawler.text();
  expect(html).toContain(`rel="canonical" href="${canonical}"`);
  expect(html).toContain('name="referrer" content="no-referrer"');
  expect(html).toContain('name="twitter:card" content="summary_large_image"');
  const ogImage = new URL(html.match(/property="og:image" content="([^"]+)"/)?.[1] ?? '');
  const twitterImage = new URL(html.match(/name="twitter:image" content="([^"]+)"/)?.[1] ?? '');
  for (const image of [ogImage, twitterImage]) {
    expect(image.origin).toBe('https://tracktoken.example');
    expect(image.pathname).toBe(approvedPath + '/opengraph-image');
  }
  const images = await Promise.all([ogImage, twitterImage].map(image => request.get(image.pathname + image.search)));
  const pngs = await Promise.all(images.map(async image => {
    expect(image.status()).toBe(200);
    expect(image.headers()['content-type']).toBe('image/png');
    expect(image.headers()['cache-control']).toBe('no-store');
    const png = await image.body();
    expect(png.readUInt32BE(16)).toBe(1200);
    expect(png.readUInt32BE(20)).toBe(630);
    return png;
  }));
  expect(pngs[0].equals(pngs[1])).toBe(true);
  const zero = await request.get(zeroPath + '/opengraph-image');
  expect(pngs[0].equals(await zero.body())).toBe(false);
  const json = await request.get('/api' + approvedPath.replace('/report/', '/reports/'));
  expect(json.status()).toBe(200);
  expect(await json.json()).toMatchObject({ data: { slug: 'a'.repeat(22), result: { monthlySavingsUsd: '9500' } } });
});
