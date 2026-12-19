import 'server-only';

import { getCatalog, resolveWorkloadPricing } from '@/lib/catalog';
import { optimizeWorkloads } from '@/lib/engine';
import { formatReportUsd } from '@/lib/reports/format';
import type { WorkloadLine } from '@/lib/validation/contracts';

const example = {
  id: '163896a1-faf6-4e05-9fdc-feb6d85a9b73',
  providerId: 'anthropic',
  modelId: 'claude-sonnet-5.5',
  monthlyRequests: 100_000,
  avgInputTokens: 2_000,
  avgOutputTokens: 300,
  taskType: 'classification_extraction',
  qualityRequirement: 'good_enough',
  repeatedPrefixShare: 0.6,
  batchEligibleShare: 0.5,
} satisfies WorkloadLine;

const quantity = new Intl.NumberFormat('en-US');
const percentage = new Intl.NumberFormat('en-US', { style: 'percent' });

export function ExampleReport() {
  const pricing = resolveWorkloadPricing(example);
  const analysis = optimizeWorkloads([example]);
  if (!pricing.ok || !analysis.ok) {
    return <p className="sample-report sample-report-body">Example report temporarily unavailable.</p>;
  }

  const { currentMonthlyUsd, optimizedMonthlyUsd, annualSavingsUsd } = analysis.value.result;
  const source = getCatalog().sources.find(entry => entry.id === pricing.band.sourceIds[0]);

  return (
    <figure id="example-report" className="sample-report" aria-labelledby="sample-title">
      <div className="sample-report-header">
        <h2 id="sample-title" className="text-base font-semibold">Example cost report</h2>
        <span className="text-sm text-secondary-foreground">Mock workload · USD</span>
      </div>
      <div className="sample-report-body">
        <dl>
          <dt className="mb-1 text-sm font-medium text-secondary-foreground">Estimated annual savings</dt>
          <dd className="sample-savings">{formatReportUsd(annualSavingsUsd)}</dd>
        </dl>
        <dl className="sample-spend">
          <div><dt>Current monthly spend</dt><dd>{formatReportUsd(currentMonthlyUsd)}</dd></div>
          <div><dt>Optimized monthly spend</dt><dd>{formatReportUsd(optimizedMonthlyUsd)}</dd></div>
        </dl>
      </div>
      <figcaption className="sample-report-footer">
        {pricing.model.displayName} · {quantity.format(example.monthlyRequests)} requests/month ·{' '}
        {quantity.format(example.avgInputTokens)} input and {quantity.format(example.avgOutputTokens)} output tokens/request.
        Assumes {percentage.format(example.repeatedPrefixShare)} repeated prefix and{' '}
        {percentage.format(example.batchEligibleShare)} batch-eligible traffic.
        {source && (
          <> <a href={source.url} className="font-semibold text-accent underline underline-offset-2">List pricing</a>{' '}
          checked {source.checkedOn}.</>
        )}
      </figcaption>
    </figure>
  );
}
