import type { WorkloadLine } from '../validation/contracts';
import { computeLineCost } from './baseline';
import { PricingDecimal } from './pricing';
import { computeReplacement, getApprovedReplacementCandidates } from './replacement';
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

  const { candidates } = getApprovedReplacementCandidates(line, replacementModels);
  const replacement = computeReplacement(line, baseline.value, candidates);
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
