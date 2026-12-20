import { expect, test, type Page } from '@playwright/test';
import { getCatalog } from '../../src/lib/catalog';

const reportSlug = 'aB9_aaaaaaaaaaaaaaaaaa';
const draftKey = 'tracktoken-workloads';

function workload(page: Page, index = 1) {
  return page.getByRole('group', { name: `Workload ${index}`, exact: true });
}

async function fillWorkload(page: Page) {
  const line = workload(page);
  await line.getByLabel('Provider', { exact: true }).selectOption('openai');
  await line.getByLabel('Current model').selectOption('gpt-6.2-sol');
  await line.getByLabel('Monthly requests').fill('12,000');
  await line.getByLabel('Average input tokens').fill('1500');
  await line.getByLabel('Average output tokens').fill('100');
  await line.getByLabel('Task type').selectOption('classification_extraction');
  await line.getByLabel('Quality requirement').selectOption('good_enough');
  await line.getByLabel('Repeated input prefix (%)').fill('12.5');
  await line.getByLabel('Batch-eligible requests (%)').fill('50');
}

test('preserves editable workloads across reload and clears them only after confirmation', async ({ page }) => {
  await page.goto('/calculator');
  await fillWorkload(page);
  await page.getByRole('button', { name: 'Duplicate workload 1' }).click();
  await expect(workload(page, 2).getByRole('heading', { name: 'Workload 2' })).toBeFocused();
  await expect(workload(page, 2).getByLabel('Monthly requests')).toHaveValue('12,000');
  await workload(page, 2).getByLabel('Monthly requests').fill('250');

  await page.getByRole('button', { name: 'Add workload' }).click();
  await expect(workload(page, 3)).toBeVisible();
  await page.reload();
  await expect(workload(page, 1).getByLabel('Monthly requests')).toHaveValue('12,000');
  await expect(workload(page, 2).getByLabel('Monthly requests')).toHaveValue('250');
  await page.getByRole('button', { name: 'Remove workload 3' }).click();
  await expect(workload(page, 3)).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear draft', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Keep draft' })).toBeFocused();
  await page.getByRole('button', { name: 'Keep draft' }).click();
  await expect(workload(page, 2)).toBeVisible();
  await page.getByRole('button', { name: 'Clear draft', exact: true }).click();
  await page.getByRole('button', { name: 'Clear all workloads' }).click();
  await expect(workload(page, 1).getByLabel('Provider', { exact: true })).toBeFocused();
  await page.reload();
  await expect(workload(page, 1).getByLabel('Monthly requests')).toHaveValue('');
  await expect(page.getByRole('button', { name: 'Remove workload 1' })).toBeDisabled();
  await expect(workload(page, 2)).toHaveCount(0);
});

test('focuses invalid fields and consent, suppresses duplicate POSTs, and keeps the draft after failures', async ({ page }) => {
  const bodies: unknown[] = [];
  let release: () => void = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/reports', async route => {
    bodies.push(route.request().postDataJSON());
    if (bodies.length === 1) {
      await hold;
      await route.fulfill({ status: 503, json: { error: { code: 'REPORT_UNAVAILABLE' } } });
    } else {
      await route.fulfill({ status: 200, json: { data: { slug: reportSlug } } });
    }
  });
  await page.route(url => url.pathname === `/report/${reportSlug}`, route =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Mock report destination</h1>' }),
  );

  try {
    await page.goto('/calculator');
    const submit = page.getByRole('button', { name: 'Generate report' });
    await submit.click();
    await expect(workload(page).getByLabel('Provider', { exact: true })).toBeFocused();
    expect(bodies).toHaveLength(0);
    await fillWorkload(page);
    const consent = page.getByRole('checkbox', { name: /I agree to create a report/ });
    await submit.click();
    await expect(consent).toBeFocused();
    expect(bodies).toHaveLength(0);
    await consent.check();
    await workload(page).getByLabel('Monthly requests').fill('12000');
    await expect(consent).not.toBeChecked();
    await consent.check();
    await submit.click();
    await expect.poll(() => bodies.length).toBe(1);
    await expect(page.getByRole('button', { name: 'Creating report…' })).toHaveAttribute('aria-disabled', 'true');
    await page.getByRole('form', { name: 'Workload editor' }).evaluate(form => {
      if (form instanceof HTMLFormElement) {
        form.requestSubmit();
        form.requestSubmit();
      }
    });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({
      catalogVersion: getCatalog().version,
      publicDisclosureAccepted: true,
      workloads: [{
        id: expect.stringMatching(/^[\da-f-]{36}$/),
        providerId: 'openai', modelId: 'gpt-6.2-sol', monthlyRequests: 12000,
        avgInputTokens: 1500, avgOutputTokens: 100, taskType: 'classification_extraction',
        qualityRequirement: 'good_enough', repeatedPrefixShare: 0.125, batchEligibleShare: 0.5,
      }],
    });

    release();
    await expect(page.getByRole('complementary', { name: 'Review workloads' }).getByRole('alert')).toContainText('Your draft is still here');
    await expect(workload(page).getByLabel('Monthly requests')).toHaveValue('12000');
    await submit.click();
    await expect(page).toHaveURL(new RegExp(`/report/${reportSlug}$`));
    expect(bodies).toEqual([bodies[0], bodies[0]]);
  } finally {
    release();
  }
});

test('refreshes a stale catalog, preserves retired selections, and observes a rate limit without auto-retrying', async ({ page }) => {
  const catalog = getCatalog();
  const replacementCatalog = {
    ...catalog,
    version: 'test-updated-catalog',
    models: catalog.models.filter(model => model.id !== 'gpt-6.2-sol'),
  };
  const bodies: { catalogVersion: string }[] = [];
  let refreshes = 0;

  await page.route('**/api/models', async route => {
    refreshes++;
    await route.fulfill(refreshes === 1
      ? { status: 503, json: { error: { code: 'CATALOG_UNAVAILABLE' } } }
      : { status: 200, json: { data: replacementCatalog } });
  });
  await page.route('**/api/reports', async route => {
    bodies.push(route.request().postDataJSON());
    await route.fulfill(bodies.length === 1
      ? { status: 409, json: { error: { code: 'STALE_CATALOG' } } }
      : { status: 429, headers: { 'Retry-After': '1' }, json: { error: { code: 'RATE_LIMITED' } } });
  });

  await page.goto('/calculator');
  await fillWorkload(page);
  const consent = page.getByRole('checkbox', { name: /I agree to create a report/ });
  const submit = page.getByRole('button', { name: 'Generate report' });
  await consent.check();
  await submit.click();
  await expect(page.getByRole('complementary', { name: 'Review workloads' }).getByRole('alert')).toContainText('latest catalog is temporarily unavailable');
  await expect(workload(page).getByLabel('Monthly requests')).toHaveValue('12,000');
  await page.getByRole('button', { name: 'Retry catalog refresh' }).click();
  await expect(page.getByText('Catalog updated.', { exact: false })).toBeVisible();
  await expect(consent).not.toBeChecked();
  await expect(workload(page).getByLabel('Current model')).toHaveValue('gpt-6.2-sol');
  await expect(workload(page).getByText('This model is unavailable.', { exact: false })).toBeVisible();

  await workload(page).getByLabel('Current model').selectOption('gpt-6-luna');
  await consent.check();
  await submit.click();
  await expect(page.getByText('Too many report requests.', { exact: false })).toBeVisible();
  await expect(submit).toHaveAttribute('aria-disabled', 'true');
  await expect(submit).not.toHaveAttribute('aria-disabled', 'true');
  expect(bodies.map(body => body.catalogVersion)).toEqual([catalog.version, replacementCatalog.version]);
  await expect(workload(page).getByLabel('Monthly requests')).toHaveValue('12,000');
});

test('recovers a corrupt draft and fits narrow and wide layouts', async ({ page }) => {
  await page.addInitScript(key => window.localStorage.setItem(key, '{'), draftKey);
  await page.goto('/calculator');
  await expect(page.getByText('The saved draft could not be read.', { exact: false })).toBeVisible();
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const control = await workload(page).getByLabel('Provider', { exact: true }).boundingBox();
    expect(control?.height).toBeGreaterThanOrEqual(44);
  }
});
