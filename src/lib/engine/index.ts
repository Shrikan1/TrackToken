/**
 * Public engine exports.
 *
 * Import from here, not from individual engine modules.
 * This keeps internal arithmetic helpers and module structure private
 * and gives one stable surface to change.
 */

export { computeLineCost, computeWorkloadCosts } from './baseline';
export { filterEligibleCandidates } from './eligibility';
export { computeReplacement } from './replacement';
export { computeCaching, DEFAULT_HIT_RATE } from './caching';
export { computeBatch } from './batch';

export type {
  // Shared
  UsdString,
  CostResult,
  EngineError,
  // Baseline
  LineBaseCost,
  WorkloadCosts,
  // Eligibility / replacement
  QualityEntry,
  EligibleCandidate,
  CandidateOption,
  CandidatePricingFailure,
  ReplacementResult,
  // Caching
  CachingResult,
  CachingCostBreakdown,
  CachingNotApplicableReason,
  // Batch
  BatchResult,
  BatchNotApplicableReason,
} from './types';
