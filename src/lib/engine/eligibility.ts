import { getCatalog } from '../catalog/index';
import type { ModelCatalogEntry, QualityTier, WorkloadLine } from '../validation/contracts';
import type { CandidateIneligibility, EligibleCandidate } from './types';

function tierSatisfiesRequirement(
  candidateTier: QualityTier,
  qualityRequirement: WorkloadLine['qualityRequirement'],
): boolean {
  switch (qualityRequirement) {
    case 'must_stay_frontier':
      return candidateTier === 'frontier';
    case 'good_enough':
      return candidateTier === 'frontier' || candidateTier === 'mid';
    case 'cheapest_that_works':
      return true;
  }
}

export function filterEligibleCandidates(line: WorkloadLine): EligibleCandidate[] {
  const candidates: EligibleCandidate[] = [];
  for (const model of getCatalog().models) {
    const candidate = checkCandidateEligibility(line, model);
    if (typeof candidate !== 'string') candidates.push(candidate);
  }
  return candidates;
}

export function checkCandidateEligibility(
  line: WorkloadLine,
  model: ModelCatalogEntry,
): EligibleCandidate | CandidateIneligibility {
  if (model.optimizationSupport !== 'supported') return 'OPTIMIZATION_UNSUPPORTED';
  if (model.id === line.modelId && model.providerId === line.providerId) return 'CURRENT_MODEL';
  const contextFits = model.maxContextTokens >= line.avgInputTokens + line.avgOutputTokens;
  const outputFits = model.maxOutputTokens >= line.avgOutputTokens;
  if (!contextFits) return 'CONTEXT_LIMIT';
  if (!outputFits) return 'OUTPUT_LIMIT';

  const qualityEntry = model.quality.find(
    quality => quality.taskType === line.taskType &&
      tierSatisfiesRequirement(quality.tier, line.qualityRequirement),
  );
  return qualityEntry ? { model, qualityEntry } : 'NO_QUALIFYING_TASK_TIER';
}
