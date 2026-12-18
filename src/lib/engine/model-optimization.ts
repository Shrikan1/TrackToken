import type { WorkloadLine } from '../validation/contracts';
import { computeLineCost } from './baseline';
import { filterEligibleCandidates } from './eligibility';
import { PricingDecimal } from './pricing';
import { computeReplacement } from './replacement';
import { computeRouting } from './routing';
import type { CostResult, ModelOptimizationInput, ModelOptimizationResult } from './types';

export function computeModelOptimization(
  line: WorkloadLine,
  { routing: routingInput, replacementModels = [] }: ModelOptimizationInput = {},
): CostResult<ModelOptimizationResult> {
  const baseline = computeLineCost(line);
  if (!baseline.ok) return baseline;
  const routing = computeRouting(line, routingInput);
  if (!routing.ok) return routing;

  const replacementCandidates = filterEligibleCandidates(line).filter(({ model }) =>
    replacementModels.some(candidate => candidate.providerId === model.providerId && candidate.modelId === model.id),
  );
  const replacement = computeReplacement(line, baseline.value, replacementCandidates);
  const selected = new PricingDecimal(routing.value.optimizedCostUsd).lessThan(replacement.optimizedCostUsd)
    ? routing.value
    : replacement;

  return {
    ok: true,
    value: {
      workloadId: line.id,
      strategy: selected.strategy,
      baselineCostUsd: baseline.value.totalCostUsd,
      optimizedCostUsd: selected.optimizedCostUsd,
      savingsUsd: selected.savingsUsd,
      replacement,
      routing: routing.value,
    },
  };
}
