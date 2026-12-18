import type { WorkloadLine } from '../validation/contracts';
import { getLinePricing, priceRequests, PricingDecimal, toUsdString } from './pricing';
import type { CostResult, LineBaseCost, WorkloadCosts } from './types';

export function computeLineCost(line: WorkloadLine): CostResult<LineBaseCost> {
  const pricing = priceStandardLine(line);
  if (!pricing.ok) return pricing;

  const { model, input, output } = pricing.value;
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

export function priceStandardLine(line: WorkloadLine) {
  const pricing = getLinePricing(line);
  if (!pricing.ok) return pricing;

  const charges = priceRequests(line, line.monthlyRequests, pricing.value.band.standard);
  return { ok: true as const, value: { ...pricing.value, ...charges } };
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
