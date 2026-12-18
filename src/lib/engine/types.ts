import type { ModelCatalogEntry, TaskType, QualityTier } from '../validation/contracts';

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
