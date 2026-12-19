/**
 * Public engine exports.
 *
 * Import from here, not from individual engine modules.
 * This keeps internal arithmetic helpers and module structure private
 * and gives one stable surface to change.
 */

export const ENGINE_VERSION = '1.0.0';

export { computeLineCost, computeWorkloadCosts } from './baseline';
export { filterEligibleCandidates } from './eligibility';
export { computeReplacement } from './replacement';
export { computeCaching, DEFAULT_HIT_RATE } from './caching';
export { computeBatch } from './batch';
export { computeRouting } from './routing';
export { computeModelOptimization } from './model-optimization';
export { optimizeWorkloads } from './optimizer';
export type { RoutingInput } from '../validation/contracts';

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
  // Routing / model strategy comparison
  RoutingAllocation,
  RoutingCandidateDecision,
  RoutingKeepReason,
  RoutingResult,
  ModelOptimizationInput,
  ModelOptimizationResult,
  // Unified optimization
  ModelIdentity,
  OptimizationOptions,
  OptimizationResult,
  WorkloadOptimizationDecision,
  ScenarioDecision,
  TrafficRate,
  TrafficSegment,
  PricingLimitation,
  ReplacementRejection,
} from './types';
