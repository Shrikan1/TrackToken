
import type { ModelCatalogEntry, TaskType, QualityTier } from '../validation/contracts';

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
  code:
    | 'UNKNOWN_MODEL'
    | 'NO_PRICE_BAND'
    | 'ZERO_TOKEN_USAGE'
    | 'INVALID_INPUT';
  workloadId: string;
  message: string;
}

export type CostResult<T> =
  | { ok: true;  value: T }
  | { ok: false; error: EngineError };


export interface QualityEntry {
  taskType:   TaskType;
  tier:       QualityTier;
  sourceIds:  string[];
  note:       string;
}

export interface EligibleCandidate {
  model:        ModelCatalogEntry;
  qualityEntry: QualityEntry;
}


export interface CandidateOption {
  model:          ModelCatalogEntry;
  qualityEntry:   QualityEntry;
  monthlyCostUsd: UsdString;
  savingsUsd:     UsdString;
  tradeoff:       string;
  sourceIds:      string[];
}

export interface ReplacementResult {
  workloadId:       string;
  strategy:         'keep' | 'replace';
  baselineCostUsd:  UsdString;
  optimizedCostUsd: UsdString;
  savingsUsd:       UsdString;
  topOptions:       CandidateOption[];
  eligibleCount:    number;
  cheaperCount:     number;
}
