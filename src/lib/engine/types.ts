/**
 * Engine result types — internal shapes returned by the cost engine.
 *
 * These types are intentionally separate from the public API contracts in
 * contracts.ts. The engine works with these richer internal types; the
 * report service maps them to the public ResultSnapshot schema.
 *
 * All monetary values are plain strings representing exact decimal USD
 * amounts (e.g. "12.345678"). The engine computes with Decimal internally
 * and serializes at its output boundary. Callers must not parse these as
 * JavaScript floats for further arithmetic.
 */

import type { ModelCatalogEntry } from '../validation/contracts';

/** A USD monetary amount serialized as a decimal string. Never a JS number. */
export type UsdString = string;

/**
 * Cost breakdown for a single workload line at baseline (standard) rates.
 * Baseline = no caching, no batching, no routing — just published standard rates.
 */
export interface LineBaseCost {
  /** The workload line this cost was calculated for. */
  workloadId: string;

  /** The model entry used for the calculation. */
  model: ModelCatalogEntry;

  /** Cost of input tokens only (requests × avgInputTokens × inputRate / 1M). */
  inputCostUsd: UsdString;

  /** Cost of output tokens only (requests × avgOutputTokens × outputRate / 1M). */
  outputCostUsd: UsdString;

  /** Total line cost: inputCostUsd + outputCostUsd. */
  totalCostUsd: UsdString;
}

/** Aggregate result across all workload lines. */
export interface WorkloadCosts {
  /** Per-line cost breakdowns, in the same order as the input workloads. */
  lines: LineBaseCost[];

  /** Sum of all line totalCostUsd values. */
  totalCostUsd: UsdString;
}

/**
 * A structured error returned when the engine cannot compute a cost.
 * The engine never throws for recoverable input errors — it returns this instead.
 */
export interface EngineError {
  code:
    | 'UNKNOWN_MODEL'       // Provider/model pair not in catalog
    | 'NO_PRICE_BAND'       // No price band covers the input token count
    | 'ZERO_TOKEN_USAGE'    // Non-zero requests with zero tokens
    | 'INVALID_INPUT';      // Negative values or other structural problems
  workloadId: string;
  message: string;
}

/** Discriminated union: either a successful cost result or a typed error. */
export type CostResult<T> =
  | { ok: true;  value: T }
  | { ok: false; error: EngineError };
