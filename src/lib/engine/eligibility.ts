
import type { WorkloadLine, ModelCatalogEntry, QualityTier } from '../validation/contracts';
import type { EligibleCandidate, QualityEntry } from './types';
import { getCatalog } from '../catalog/index';


function tierSatisfiesRequirement(
  candidateTier:       QualityTier,
  qualityRequirement:  WorkloadLine['qualityRequirement'],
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


function contextWindowFits(model: ModelCatalogEntry, line: WorkloadLine): boolean {
  return model.maxContextTokens >= line.avgInputTokens + line.avgOutputTokens;
}

function outputLimitFits(model: ModelCatalogEntry, line: WorkloadLine): boolean {
  return model.maxOutputTokens >= line.avgOutputTokens;
}


function isCurrentModel(model: ModelCatalogEntry, line: WorkloadLine): boolean {
  return model.id === line.modelId && model.providerId === line.providerId;
}


export function filterEligibleCandidates(line: WorkloadLine): EligibleCandidate[] {
  const catalog = getCatalog();
  const candidates: EligibleCandidate[] = [];

  for (const model of catalog.models) {
    if (model.optimizationSupport !== 'supported') continue;

    if (isCurrentModel(model, line)) continue;

    if (!contextWindowFits(model, line)) continue;

    if (!outputLimitFits(model, line)) continue;

    const qualityEntry = model.quality.find(
      q => q.taskType === line.taskType &&
           tierSatisfiesRequirement(q.tier, line.qualityRequirement),
    );

    if (!qualityEntry) continue;

    candidates.push({ model, qualityEntry: qualityEntry as QualityEntry });
  }

  return candidates;
}
