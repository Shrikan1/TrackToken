import { expect, test, type Page } from '@playwright/test';
import { getCatalog } from '../../src/lib/catalog';
import { extractedWorkload } from '../fixtures/intake';

const prompt = 'Synthetic workload description, unique for the storage check.';
const response = { data: { catalogVersion: getCatalog().version, workloads: [extractedWorkload] } };
const workload = (page: Page, number = 1) => page.getByRole('group', { name: `Workload ${number}`, exact: true });

async function describeWorkload(page: Page, text = prompt) {
  const description = page.getByLabel('Workload description');
  if (!await description.isVisible()) await page.getByText('Describe a workload with AI', { exact: true }).click();
  await description.fill(text);
  await page.getByRole('button', { name: 'Extract workloads' }).click();
}

test('reviews suggestions before replacing and requires missing fields and inferred values before a report', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 850 });
  await page.route('**/api/intake', route => route.fulfill({ json: response }));
  const reports: unknown[] = [];
  await page.route('**/api/reports', route => {
    reports.push(route.request().postDataJSON());
    return route.fulfill({ status: 503, json: { error: { code: 'REPORT_UNAVAILABLE' } } });
  });
  await page.goto('/calculator');
  await workload(page).getByLabel('Monthly requests').fill('42');
  await describeWorkload(page);
  const preview = page.getByRole('region', { name: 'Extracted workload preview' });
  await expect(preview).toContainText('Explicit.');
  await expect(preview).toContainText('Inferred.');
  await expect(preview).toContainText('Unknown.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(workload(page).getByLabel('Monthly requests')).toHaveValue('42');
  await page.getByRole('button', { name: 'Replace draft' }).click();
  await workload(page).getByLabel('Monthly requests').fill('43');
  await expect(page.getByRole('button', { name: 'Replace all workloads' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Replace draft' }).click();
  await page.getByRole('button', { name: 'Replace all workloads' }).click();
  await expect(workload(page).getByLabel('Monthly requests')).toHaveValue('12000');
  await expect(workload(page).getByLabel('Average output tokens')).toHaveValue('');
  const stored = await page.evaluate(() => localStorage.getItem('tracktoken-workloads'));
  expect(stored).not.toContain(prompt);
  expect(stored).not.toContain('fixture evidence');

  await page.reload();
  const generate = page.getByRole('button', { name: 'Generate report' });
  await generate.click();
  await expect(workload(page).getByLabel('Average output tokens')).toBeFocused();
  await workload(page).getByLabel('Average output tokens').fill('100');
  const confirm = workload(page).getByRole('button', { name: 'Confirm inferred values' });
  const consent = page.getByRole('checkbox', { name: /I agree to create a report/ });
  await consent.check();
  await generate.click();
  await expect(confirm).toBeFocused();
  expect(reports).toHaveLength(0);
  await confirm.click();
  await expect(consent).not.toBeChecked();
  await consent.check();
  await generate.click();
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0]).toMatchObject({ publicDisclosureAccepted: true, workloads: [
    { avgOutputTokens: 100, monthlyRequests: 12000, repeatedPrefixShare: 0.29 },
  ] });
  expect(JSON.stringify(reports[0])).not.toMatch(/origins|scenarioApprovalId|description/);
});

test('cancels an in-flight response and appends the next preview without replacing manual edits', async ({ page }) => {
  let calls = 0;
  let release = () => {};
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/intake', async route => {
    calls++;
    if (calls === 1) {
      await hold;
      await route.fulfill({ json: { data: { ...response.data, workloads: [{
        ...extractedWorkload, monthlyRequests: { value: 999, origin: 'explicit' },
      }] } } }).catch(() => {});
      return;
    }
    await route.fulfill({ json: response });
  });
  try {
    await page.goto('/calculator');
    await describeWorkload(page);
    await expect.poll(() => calls).toBe(1);
    await page.locator('textarea').evaluate(textarea => textarea.closest('form')?.requestSubmit());
    await workload(page).getByLabel('Monthly requests').fill('77');
    await page.getByRole('button', { name: 'Cancel extraction' }).click();
    await expect(page.getByText('Extraction canceled.', { exact: false })).toBeVisible();
    release();
    await describeWorkload(page, 'Try the updated description.');
    await page.getByRole('button', { name: 'Add to draft' }).click();
    await expect(workload(page).getByLabel('Monthly requests')).toHaveValue('77');
    await expect(workload(page, 2).getByLabel('Monthly requests')).toHaveValue('12000');
    expect(calls).toBe(2);
  } finally {
    release();
  }
});

test('falls back to manual entry on malformed output, budget exhaustion, rate limits, and timeout', async ({ page }) => {
  const failures = [
    { status: 200, body: '{' },
    { status: 429, json: { error: { code: 'INTAKE_BUDGET_EXHAUSTED' } } },
    { status: 429, headers: { 'Retry-After': '2' }, json: { error: { code: 'INTAKE_RATE_LIMITED' } } },
    { status: 504, json: { error: { code: 'INTAKE_TIMEOUT' } } },
    { status: 503, json: { error: { code: 'INTAKE_UNAVAILABLE' } } },
  ];
  await page.route('**/api/intake', route => route.fulfill(failures.shift()!));
  await page.goto('/calculator');
  const descriptions = [
    'could not prepare a usable workload preview', 'reached its daily budget',
    'Too many AI requests', 'AI took too long', 'temporarily unavailable',
  ];
  for (const message of descriptions) {
    await describeWorkload(page);
    await expect(page.getByText(message, { exact: false })).toBeVisible();
    if (message === 'Too many AI requests') {
      const extract = page.getByRole('button', { name: 'Extract workloads' });
      await expect(extract).toBeDisabled();
      await expect(extract).toBeEnabled();
    }
    await expect(workload(page).getByLabel('Monthly requests')).toBeEditable();
  }
  await expect(page.getByRole('region', { name: 'Extracted workload preview' })).toHaveCount(0);
});
