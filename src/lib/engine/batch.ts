import type { WorkloadLine } from '../validation/contracts';
import { getLinePricing, priceRequests, PricingDecimal, toUsdString, ZERO_USD } from './pricing';
import type { BatchNotApplicableReason, BatchResult, UsdString } from './types';

/** Estimate standalone monthly batch savings against the supplied standard baseline. */
export function computeBatch(line: WorkloadLine, baselineCostUsd: UsdString): BatchResult {
  const { batchEligibleShare, monthlyRequests } = line;
  const unchanged = {
    workloadId: line.id,
    applicable: false,
    baselineCostUsd,
    optimizedCostUsd: baselineCostUsd,
    savingsUsd: ZERO_USD,
    batchRequests: 0,
    standardRequests: monthlyRequests,
    assumptions: [],
  };

  const pricing = getLinePricing(line);
  if (!pricing.ok) {
    return { ...unchanged, notApplicableReason: 'PRICING_FAILED', pricingError: pricing.error };
  }
  if (!(batchEligibleShare >= 0 && batchEligibleShare <= 1)) {
    return {
      ...unchanged,
      notApplicableReason: 'PRICING_FAILED',
      pricingError: {
        code: 'INVALID_INPUT',
        workloadId: line.id,
        message: 'The batch-eligible share must be between 0 and 1.',
      },
    };
  }

  const batchRequests = new PricingDecimal(monthlyRequests).times(batchEligibleShare).floor().toNumber();
  const standardRequests = monthlyRequests - batchRequests;
  const notApplicable = (reason: BatchNotApplicableReason, assumptions: string[] = []): BatchResult => ({
    ...unchanged,
    notApplicableReason: reason,
    batchRequests,
    standardRequests,
    assumptions,
  });

  if (monthlyRequests === 0) return notApplicable('ZERO_REQUESTS');
  if (batchEligibleShare === 0) return notApplicable('ZERO_BATCH_SHARE');

  const { model, band } = pricing.value;
  if (!band.batch) {
    return notApplicable('NO_BATCH_SUPPORT', [
      `${model.displayName} does not have published batch pricing for this token range.`,
    ]);
  }
  if (batchRequests === 0) {
    return notApplicable('NO_WHOLE_BATCH_REQUESTS', ['The eligible share amounts to less than one monthly request.']);
  }

  const batch = priceRequests(line, batchRequests, band.batch);
  const standard = priceRequests(line, standardRequests, band.standard);
  const optimizedCostUsd = toUsdString(batch.input.plus(batch.output).plus(standard.input).plus(standard.output));
  const savings = new PricingDecimal(baselineCostUsd).minus(optimizedCostUsd);
  if (!savings.greaterThan(0)) {
    return notApplicable('NOT_ECONOMICAL', ['Batch pricing produces no monthly savings at the displayed precision.']);
  }

  return {
    workloadId: line.id,
    applicable: true,
    baselineCostUsd,
    optimizedCostUsd,
    savingsUsd: toUsdString(savings),
    batchRequests,
    standardRequests,
    assumptions: [
      `${batchRequests} of ${monthlyRequests} monthly requests use batch rates. The remaining ${standardRequests} use standard rates.`,
      'Batch requests typically have a 24-hour turnaround window. The estimate uses standalone batch rates.',
    ],
  };
}
