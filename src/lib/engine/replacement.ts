import type { WorkloadLine } from '../validation/contracts';
import { computeLineCost } from './baseline';
import { PricingDecimal, toUsdString, ZERO_USD } from './pricing';
import type {
  CandidateOption,
  CandidatePricingFailure,
  EligibleCandidate,
  LineBaseCost,
  ReplacementResult,
} from './types';

const MAX_OPTIONS = 3;

function buildTradeoff(candidate: EligibleCandidate): string {
  const { model, qualityEntry } = candidate;
  const task = qualityEntry.taskType.replace(/_/g, '/');
  return `${model.displayName} (${qualityEntry.tier} tier for ${task}): ${qualityEntry.note}`;
}

function sortCandidatesCheapestFirst(options: CandidateOption[]): CandidateOption[] {
  return options.sort((a, b) => {
    const costDiff = new PricingDecimal(a.monthlyCostUsd).comparedTo(b.monthlyCostUsd);
    if (costDiff !== 0) return costDiff;
    if (a.model.id === b.model.id) return 0;
    return a.model.id < b.model.id ? -1 : 1;
  });
}

export function computeReplacement(
  line: WorkloadLine,
  baselineCost: LineBaseCost,
  candidates: EligibleCandidate[],
): ReplacementResult {
  const baseline = new PricingDecimal(baselineCost.totalCostUsd);
  const cheaperOptions: CandidateOption[] = [];
  const pricingFailures: CandidatePricingFailure[] = [];

  for (const candidate of candidates) {
    const { providerId, id: modelId } = candidate.model;
    const priced = computeLineCost({ ...line, providerId, modelId });
    if (!priced.ok) {
      pricingFailures.push({ providerId, modelId, error: priced.error });
      continue;
    }
    const savings = baseline.minus(priced.value.totalCostUsd);
    if (!savings.greaterThan(0)) continue;

    cheaperOptions.push({
      model: candidate.model,
      qualityEntry: candidate.qualityEntry,
      monthlyCostUsd: priced.value.totalCostUsd,
      savingsUsd: toUsdString(savings),
      tradeoff: buildTradeoff(candidate),
      sourceIds: candidate.qualityEntry.sourceIds,
    });
  }

  const topOptions = sortCandidatesCheapestFirst(cheaperOptions).slice(0, MAX_OPTIONS);
  const best = topOptions[0];

  return {
    workloadId: line.id,
    strategy: best ? 'replace' : 'keep',
    baselineCostUsd: baselineCost.totalCostUsd,
    optimizedCostUsd: best?.monthlyCostUsd ?? baselineCost.totalCostUsd,
    savingsUsd: best?.savingsUsd ?? ZERO_USD,
    topOptions,
    eligibleCount: candidates.length,
    cheaperCount: cheaperOptions.length,
    pricingFailures,
  };
}
