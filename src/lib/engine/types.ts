import type { ModelCatalogEntry, ResultSnapshot, RoutingInput, TaskType, QualityTier } from '../validation/contracts';

/** USD serialized as a plain decimal string. */
export type UsdString = string;

export interface LineBaseCost {
  workloadId: string;
  model: ModelCatalogEntry;
  inputCostUsd: UsdString;
  outputCostUsd: UsdString;
  totalCostUsd: UsdString;
}

export interface WorkloadCosts {
  lines: LineBaseCost[];
  totalCostUsd: UsdString;
}

export interface EngineError {
  code: 'UNKNOWN_MODEL' | 'NO_PRICE_BAND' | 'ZERO_TOKEN_USAGE' | 'INVALID_INPUT';
  workloadId: string;
  message: string;
}

export type CostResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: EngineError };

export interface QualityEntry {
  taskType: TaskType;
  tier: QualityTier;
  sourceIds: string[];
  note: string;
}

export interface EligibleCandidate {
  model: ModelCatalogEntry;
  qualityEntry: QualityEntry;
}

export interface CandidateOption {
  model: ModelCatalogEntry;
  qualityEntry: QualityEntry;
  monthlyCostUsd: UsdString;
  savingsUsd: UsdString;
  tradeoff: string;
  sourceIds: string[];
}

export interface CandidatePricingFailure {
  providerId: string;
  modelId: string;
  error: EngineError;
}

export interface ReplacementResult {
  workloadId: string;
  strategy: 'keep' | 'replace';
  baselineCostUsd: UsdString;
  optimizedCostUsd: UsdString;
  savingsUsd: UsdString;
  topOptions: CandidateOption[];
  eligibleCount: number;
  cheaperCount: number;
  pricingFailures: CandidatePricingFailure[];
}

export type CandidateIneligibility =
  | 'OPTIMIZATION_UNSUPPORTED'
  | 'CURRENT_MODEL'
  | 'CONTEXT_LIMIT'
  | 'OUTPUT_LIMIT'
  | 'NO_QUALIFYING_TASK_TIER';

export type RoutingCandidateDecision = { providerId: string; modelId: string } & (
  | { decision: CandidateIneligibility | 'UNKNOWN_CANDIDATE' | 'NOT_SMALLER' | 'QUALITY_VERIFICATION_MISMATCH' }
  | { decision: 'PRICING_FAILED'; error: EngineError }
  | { decision: 'PRICED'; monthlyCostUsd: UsdString; unroundedMonthlyCostUsd: UsdString }
);

export type RoutingKeepReason =
  | 'NO_ROUTING_INPUT'
  | 'INVALID_ROUTING_INPUT'
  | 'INVALID_DISTRIBUTION'
  | 'ZERO_REQUESTS'
  | 'NO_WHOLE_ROUTABLE_REQUESTS'
  | 'NO_RETAINED_REQUESTS'
  | 'NO_ELIGIBLE_CANDIDATES'
  | 'CANDIDATE_PRICING_FAILED'
  | 'NOT_ECONOMICAL';

export interface RoutingAllocation {
  retainedRequests: number;
  routedRequests: number;
}

export interface RoutingResultBase {
  workloadId: string;
  catalogVersion: string;
  baselineCostUsd: UsdString;
  optimizedCostUsd: UsdString;
  savingsUsd: UsdString;
  allocation: RoutingAllocation;
  requestedDistribution?: RoutingInput['distribution'];
  assumptions: string[];
  candidateDecisions: RoutingCandidateDecision[];
}

export type RoutingResult = RoutingResultBase & (
  | { strategy: 'keep'; reason: RoutingKeepReason; inputIssues?: string[] }
  | {
    strategy: 'route';
    reason: 'LOWEST_COST_ROUTE';
    destination: EligibleCandidate & { evidenceId: string; pricingSourceIds: string[] };
    retainedCostUsd: UsdString;
    routedCostUsd: UsdString;
  }
);

export interface ModelOptimizationInput {
  routing?: RoutingInput;
  /** Candidate identities approved for the full workload. */
  replacementModels?: readonly ModelIdentity[];
}

export interface ModelOptimizationResult {
  workloadId: string;
  strategy: 'keep' | 'replace' | 'route';
  baselineCostUsd: UsdString;
  optimizedCostUsd: UsdString;
  savingsUsd: UsdString;
  replacement: ReplacementResult;
  routing: RoutingResult;
}

export interface ModelIdentity {
  providerId: string;
  modelId: string;
}

export interface OptimizationOptions {
  byWorkload?: Readonly<Record<string, ModelOptimizationInput>>;
  /** Models eligible for the hypothetical discount on their standard uncached spend. */
  committedCapacityModels?: readonly ModelIdentity[];
}

export type TrafficRate = 'standard' | 'standard-cache' | 'batch' | 'batch-cache';

export interface TrafficSegment extends ModelIdentity {
  requests: number;
  batchEligible: boolean;
  rate: TrafficRate;
  monthlyCostUsd: UsdString;
  pricingSourceIds: string[];
}

export type UnavailableCachePricing = Exclude<CachingNotApplicableReason, 'PRICING_FAILED' | 'NOT_ECONOMICAL'>
  | 'NO_BATCH_CACHE_RATES';

export interface PricingLimitation extends ModelIdentity {
  requests: number;
  rate: Exclude<TrafficRate, 'standard'>;
  reason: UnavailableCachePricing | 'NO_BATCH_SUPPORT' | 'OPTIMIZATION_UNSUPPORTED';
}

export interface ScenarioDecision {
  strategy: 'keep' | 'replace' | 'route';
  candidate?: ModelIdentity;
  qualitySourceIds?: string[];
  routingEvidenceId?: string;
  standardCostUsd: UsdString;
  beforeCachingCostUsd: UsdString;
  optimizedCostUsd: UsdString;
  unroundedCostUsd: UsdString;
  segments: TrafficSegment[];
  pricingLimitations: PricingLimitation[];
}

export interface ReplacementRejection extends ModelIdentity {
  reason: CandidateIneligibility | 'UNKNOWN_CANDIDATE';
}

export interface WorkloadOptimizationDecision {
  workloadId: string;
  baseline: ScenarioDecision;
  selected: ScenarioDecision;
  scenarios: ScenarioDecision[];
  routing: RoutingResult;
  replacementRejections: ReplacementRejection[];
  pricingFailures: CandidatePricingFailure[];
}

export interface OptimizationResult {
  catalogVersion: string;
  result: ResultSnapshot;
  decisions: WorkloadOptimizationDecision[];
  annualCosts: {
    currentUsd: UsdString;
    optimizedUsd: UsdString;
    combinedUsd: UsdString;
  };
}

export type CachingNotApplicableReason =
  | 'NO_CACHE_SUPPORT'
  | 'STORAGE_DURATION_REQUIRED'
  | 'PREFIX_TOO_SHORT'
  | 'ZERO_PREFIX_SHARE'
  | 'ZERO_REQUESTS'
  | 'NOT_ECONOMICAL'
  | 'PRICING_FAILED';

/** Prefix hits, prefix misses, and non-prefix tokens account for all input tokens. */
export interface CachingCostBreakdown {
  readCostUsd: UsdString;
  /** Inclusive write charge or separate surcharge on prefix misses. Zero for implicit mode. */
  writeCostUsd: UsdString;
  /** Standard-rate charge on prefix misses. Zero when the write rate is inclusive. */
  missCostUsd: UsdString;
  uncachedCostUsd: UsdString;
  outputCostUsd: UsdString;
}

export interface CachingResult {
  workloadId: string;
  applicable: boolean;
  baselineCostUsd: UsdString;
  optimizedCostUsd: UsdString;
  savingsUsd: UsdString;
  notApplicableReason?: CachingNotApplicableReason;
  pricingError?: EngineError;
  breakdown?: CachingCostBreakdown;
  assumptions: string[];
}

export type BatchNotApplicableReason =
  | 'NO_BATCH_SUPPORT'
  | 'ZERO_BATCH_SHARE'
  | 'ZERO_REQUESTS'
  | 'NO_WHOLE_BATCH_REQUESTS'
  | 'NOT_ECONOMICAL'
  | 'PRICING_FAILED';

export interface BatchResult {
  workloadId: string;
  applicable: boolean;
  baselineCostUsd: UsdString;
  optimizedCostUsd: UsdString;
  savingsUsd: UsdString;
  notApplicableReason?: BatchNotApplicableReason;
  pricingError?: EngineError;
  /** Proposed batch volume, rounded down to whole requests. */
  batchRequests: number;
  /** Remaining volume in the proposed split. */
  standardRequests: number;
  assumptions: string[];
}
