
import Decimal from 'decimal.js';
import type { WorkloadLine }         from '../validation/contracts';
import type {
  LineBaseCost,
  EligibleCandidate,
  CandidateOption,
  ReplacementResult,
  UsdString,
}                                    from './types';
import { computeLineCost }           from './baseline';


const ZERO_USD: UsdString = '0.00000000';

const MAX_OPTIONS = 3;


function buildTradeoff(candidate: EligibleCandidate): string {
  const { model, qualityEntry } = candidate;
  const task = qualityEntry.taskType.replace(/_/g, '/');
  return `${model.displayName} (${qualityEntry.tier} tier for ${task}): ${qualityEntry.note}`;
}

function priceCandidateForLine(
  candidate: EligibleCandidate,
  line: WorkloadLine,
): LineBaseCost | null {
  const substitutedLine: WorkloadLine = {
    ...line,
    providerId: candidate.model.providerId,
    modelId:    candidate.model.id,
  };
  const result = computeLineCost(substitutedLine);
  return result.ok ? result.value : null;
}

function computeSavings(baselineCostUsd: UsdString, candidateCostUsd: UsdString): Decimal {
  return new Decimal(baselineCostUsd).minus(new Decimal(candidateCostUsd));
}

function sortCandidatesCheapestFirst(options: CandidateOption[]): CandidateOption[] {
  return options.sort((a, b) => {
    const costDiff = new Decimal(a.monthlyCostUsd).comparedTo(new Decimal(b.monthlyCostUsd));
    if (costDiff !== 0) return costDiff;
    return a.model.id < b.model.id ? -1 : 1;
  });
}


export function computeReplacement(
  line:          WorkloadLine,
  baselineCost:  LineBaseCost,
  candidates:    EligibleCandidate[],
): ReplacementResult {

  const eligibleCount = candidates.length;
  const cheaperOptions: CandidateOption[] = [];

  for (const candidate of candidates) {
    const priced = priceCandidateForLine(candidate, line);

    if (priced === null) continue;

    const savings = computeSavings(baselineCost.totalCostUsd, priced.totalCostUsd);

    if (!savings.greaterThan(0)) continue;

    cheaperOptions.push({
      model:          candidate.model,
      qualityEntry:   candidate.qualityEntry,
      monthlyCostUsd: priced.totalCostUsd,
      savingsUsd:     savings.toDecimalPlaces(8).toFixed(8),
      tradeoff:       buildTradeoff(candidate),
      sourceIds:      candidate.qualityEntry.sourceIds,
    });
  }

  sortCandidatesCheapestFirst(cheaperOptions);

  const topOptions = cheaperOptions.slice(0, MAX_OPTIONS);
  const cheaperCount = cheaperOptions.length;

  if (topOptions.length === 0) {
    return {
      workloadId:       line.id,
      strategy:         'keep',
      baselineCostUsd:  baselineCost.totalCostUsd,
      optimizedCostUsd: baselineCost.totalCostUsd,
      savingsUsd:       ZERO_USD,
      topOptions:       [],
      eligibleCount,
      cheaperCount,
    };
  }

  const best = topOptions[0];

  return {
    workloadId:       line.id,
    strategy:         'replace',
    baselineCostUsd:  baselineCost.totalCostUsd,
    optimizedCostUsd: best.monthlyCostUsd,
    savingsUsd:       best.savingsUsd,
    topOptions,
    eligibleCount,
    cheaperCount,
  };
}
