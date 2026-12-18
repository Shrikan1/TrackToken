import type { WorkloadLine } from '../validation/contracts';
import { getLinePricing, priceRequests, PricingDecimal, toUsdString } from './pricing';
import type { CostResult, LineBaseCost, WorkloadCosts } from './types';

export function computeLineCost(line: WorkloadLine): CostResult<LineBaseCost> {
  const pricing = getLinePricing(line);
  if (!pricing.ok) return pricing;

  const { model, band } = pricing.value;
  const { input, output } = priceRequests(line, line.monthlyRequests, band.standard);
  return {
    ok: true,
    value: {
      workloadId: line.id,
      model,
      inputCostUsd: toUsdString(input),
      outputCostUsd: toUsdString(output),
      totalCostUsd: toUsdString(input.plus(output)),
    },
  };
}

export function computeWorkloadCosts(lines: WorkloadLine[]): CostResult<WorkloadCosts> {
  const lineResults: LineBaseCost[] = [];
  let runningTotal = new PricingDecimal(0);

  for (const line of lines) {
    const result = computeLineCost(line);
    if (!result.ok) return result;

    lineResults.push(result.value);
    runningTotal = runningTotal.plus(result.value.totalCostUsd);
  }

  return {
    ok: true,
    value: {
      lines: lineResults,
      totalCostUsd: toUsdString(runningTotal),
    },
  };
}
