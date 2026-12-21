import { expect, test } from '@playwright/test';

test('renders saved technical and capacity totals and explains reviewed alternatives', async ({ page }) => {
  await page.goto(`/report/${'a'.repeat(22)}`);
  const summary = page.getByRole('region', { name: 'Cost summary' });
  await expect(summary).toContainText('$16,000.00');
  await expect(summary).toContainText('$6,500.00');
  await expect(summary).toContainText('$9,500.00');
  await expect(summary).toContainText('$114,000.00');
  await expect(summary).toContainText('59.38%');
  const chart = summary.getByRole('figure', { name: /Monthly savings breakdown/ });
  await expect(chart.getByRole('listitem')).toHaveCount(4);
  await expect(chart).toContainText('$7,600.00');
  await expect(chart).toContainText('$1,900.00');
  await expect(chart).toContainText('Prompt caching');
  await expect(chart).toContainText('Batching');
  const capacity = page.getByRole('region', { name: 'Hypothetical Meterline discount' });
  await expect(capacity).toContainText('$100.00');
  await expect(capacity).toContainText('$6,400.00');
  await expect(capacity).toContainText('$115,200.00');

  const first = page.getByRole('article', { name: /Workload 1/ });
  const second = page.getByRole('article', { name: /Workload 2/ });
  await expect(first).toContainText('Replace current model');
  await expect(second).toContainText('Applied routing share 25%');
  const alternatives = first.getByText('Eligible alternatives (2)', { exact: true });
  await alternatives.focus();
  await page.keyboard.press('Enter');
  await expect(first.getByRole('link', { name: 'Workload quality evaluation' }).first()).toHaveAttribute('href', 'https://evaluation.example.com/full');
  await expect(first.getByRole('link', { name: 'test-selected' }).first()).toHaveAttribute('href', 'https://pricing.example.com/selected');
  await expect(first.getByText('test-invalid-link (link unavailable)').first()).toBeVisible();
  await expect(page.locator('a[href^="javascript:"]')).toHaveCount(0);
  await second.getByText('Workload inputs, savings and sources').click();
  await expect(second).toContainText('The simpler quarter of requests passed the subset evaluation.');

  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('shows historical pricing and zero-spend states even without retained evidence', async ({ page }) => {
  await page.goto(`/report/${'b'.repeat(22)}`);
  await expect(page.getByText('This historical report uses its saved amounts.', { exact: false })).toBeVisible();
  await expect(page.getByText('Unavailable at zero spend', { exact: true })).toBeVisible();
  await expect(page.getByText('This workload has zero monthly requests.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Workload quality evaluation' })).toHaveCount(0);
  await page.getByText('Workload inputs, savings and sources').click();
  await expect(page.getByText('Source references are unavailable in this snapshot.')).toHaveCount(2);
  await expect(page.getByText('pricing catalog historical-catalog', { exact: false })).toBeVisible();
});

test('provides recovery for missing, temporarily unavailable, and unsafe snapshots', async ({ page }) => {
  await page.goto(`/report/${'m'.repeat(22)}`);
  await expect(page.getByRole('heading', { name: 'Report unavailable' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open workload calculator' })).toHaveAttribute('href', '/calculator');
  for (const slug of ['c'.repeat(22), 'd'.repeat(22)]) {
    await page.goto(`/report/${slug}`);
    await expect(page.getByText('The report is temporarily unavailable.', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Retry report' })).toHaveAttribute('href', `/report/${slug}`);
    await expect(page.getByText('private@example.com')).toHaveCount(0);
  }
});
