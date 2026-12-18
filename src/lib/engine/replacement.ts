import { getModel } from '../catalog/index';
import type { WorkloadLine } from '../validation/contracts';
import { computeLineCost } from './baseline';
import { checkCandidateEligibility } from './eligibility';
import { PricingDecimal, toUsdString, ZERO_USD } from './pricing';
import type {
  CandidateOption,
  CandidatePricingFailure,
  EligibleCandidate,
  LineBaseCost,
  ModelIdentity,
  ReplacementRejection,
  ReplacementResult,
} from './types';

const MAX_OPTIONS = 3;

export function buildTradeoff(candidate: EligibleCandidate): string {
  const { model, qualityEntry } = candidate;
  const task = qualityEntry.taskType.replace(/_/g, '/');
  return `${model.displayName} (${qualityEntry.tier} tier for ${task}): ${qualityEntry.note}`;
}

export function compareModelIdentities(left: ModelIdentity, right: ModelIdentity): number {
  if (left.providerId !== right.providerId) return left.providerId < right.providerId ? -1 : 1;
  if (left.modelId === right.modelId) return 0;
  return left.modelId < right.modelId ? -1 : 1;
}

export function getApprovedReplacementCandidates(line: WorkloadLine, approvals: readonly ModelIdentity[]) {
  const candidates: EligibleCandidate[] = [];
  const rejections: ReplacementRejection[] = [];
  const unique = new Map(approvals.map(({ providerId, modelId }) =>
    [JSON.stringify([providerId, modelId]), { providerId, modelId }],
  ));
  for (const approval of [...unique.values()].sort(compareModelIdentities)) {
    const model = getModel(approval.providerId, approval.modelId);
    const candidate = model ? checkCandidateEligibility(line, model) : 'UNKNOWN_CANDIDATE';
    if (typeof candidate === 'string') rejections.push({ ...approval, reason: candidate });
    else candidates.push(candidate);
  }
  return { candidates, rejections };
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
