/**
 * Baseline cost engine — deterministic, framework-free, database-free.
 *
 * Implements the formula from ARCHITECTURE.md §6:
 *   monthly cost = requests × (inputTokens × inputRate + outputTokens × outputRate) / 1_000_000
 *
 * Design decisions:
 *  - All arithmetic uses Decimal.js to avoid IEEE 754 rounding drift.
 *  - Rates are parsed from their catalog string form once per calculation.
 *  - Rounding to display precision happens only at the output boundary (toDP).
 *  - Functions are pure: same inputs always produce the same outputs.
 *  - Errors are returned as typed values, never thrown for recoverable problems.
 *
 * Scope: standard (uncached, unbatched) rates only.
 * Caching, batching, routing and Meterline discount are out of scope here.
 */

import Decimal from 'decimal.js';
import type { WorkloadLine, ModelCatalogEntry } from '../validation/contracts';
import { getModel, selectPriceBand, validateWorkloadAgainstCatalog } from '../catalog/index';
import type {
  LineBaseCost,
  WorkloadCosts,
  EngineError,
  CostResult,
  UsdString,
} from './types';

// ─── Decimal configuration ────────────────────────────────────────────────────

// 20 significant digits gives enough precision for token-price math without
// accumulating drift. We only round when serializing to display strings.
Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

/** Tokens are divided by this to convert to "per million". */
const MILLION = new Decimal(1_000_000);

/** Display precision for serialized USD strings (8 decimal places). */
const DISPLAY_DECIMAL_PLACES = 8;

// ─── Core arithmetic ──────────────────────────────────────────────────────────

/**
 * Calculates the monthly input token cost for one workload line.
 *
 * Formula: requests × avgInputTokens × inputRatePerMillion / 1_000_000
 */
function computeInputCost(
  requests: number,
  avgInputTokens: number,
  inputRatePerMillion: Decimal,
): Decimal {
  return new Decimal(requests)
    .times(avgInputTokens)
    .times(inputRatePerMillion)
    .dividedBy(MILLION);
}

/**
 * Calculates the monthly output token cost for one workload line.
 *
 * Formula: requests × avgOutputTokens × outputRatePerMillion / 1_000_000
 */
function computeOutputCost(
  requests: number,
  avgOutputTokens: number,
  outputRatePerMillion: Decimal,
): Decimal {
  return new Decimal(requests)
    .times(avgOutputTokens)
    .times(outputRatePerMillion)
    .dividedBy(MILLION);
}

/** Serializes an internal Decimal to a stable USD string for callers. */
function toUsdString(value: Decimal): UsdString {
  return value.toDecimalPlaces(DISPLAY_DECIMAL_PLACES).toFixed(DISPLAY_DECIMAL_PLACES);
}

// ─── Single-line calculation ──────────────────────────────────────────────────

/**
 * Computes the standard baseline monthly cost for a single workload line.
 *
 * Steps:
 *  1. Validate the line against the catalog (model exists, price band exists).
 *  2. Select the price band that covers the average input token count.
 *  3. Apply the standard (uncached, unbatched) rates.
 *  4. Return a typed result — never throws for recoverable input errors.
 */
export function computeLineCost(
  line: WorkloadLine,
): CostResult<LineBaseCost> {
  // Structural guard: reject obviously invalid numeric inputs before catalog lookup.
  if (line.monthlyRequests < 0 || line.avgInputTokens < 0 || line.avgOutputTokens < 0) {
    const error: EngineError = {
      code: 'INVALID_INPUT',
      workloadId: line.id,
      message: 'monthlyRequests, avgInputTokens and avgOutputTokens must be non-negative.',
    };
    return { ok: false, error };
  }

  // Semantic validation: model exists, price band exists, token usage is consistent.
  const validationError = validateWorkloadAgainstCatalog(line);
  if (validationError) {
    const error: EngineError = {
      code: validationError.code,
      workloadId: line.id,
      message: validationError.message,
    };
    return { ok: false, error };
  }

  // We have already validated the model exists above; the non-null assertion is safe.
  const model = getModel(line.providerId, line.modelId) as ModelCatalogEntry;
  const band = selectPriceBand(model, line.avgInputTokens)!;

  const inputRate  = new Decimal(band.standard.inputUsdPerMillion);
  const outputRate = new Decimal(band.standard.outputUsdPerMillion);

  const inputCost  = computeInputCost(line.monthlyRequests, line.avgInputTokens, inputRate);
  const outputCost = computeOutputCost(line.monthlyRequests, line.avgOutputTokens, outputRate);
  const totalCost  = inputCost.plus(outputCost);

  return {
    ok: true,
    value: {
      workloadId:   line.id,
      model,
      inputCostUsd: toUsdString(inputCost),
      outputCostUsd: toUsdString(outputCost),
      totalCostUsd:  toUsdString(totalCost),
    },
  };
}

// ─── Multi-line aggregation ───────────────────────────────────────────────────

/**
 * Computes baseline monthly costs for every line in a workload set and
 * returns both per-line breakdowns and the aggregate total.
 *
 * Fails fast on the first invalid line: if any line cannot be priced,
 * the entire computation stops and returns that line's error. This prevents
 * a partial result from being mistaken for a complete one.
 *
 * Aggregate total is computed from the same Decimal values used per line,
 * so the sum is exact (no double-rounding from re-parsing string results).
 */
export function computeWorkloadCosts(
  lines: WorkloadLine[],
): CostResult<WorkloadCosts> {
  const lineResults: LineBaseCost[] = [];
  let runningTotal = new Decimal(0);

  for (const line of lines) {
    const result = computeLineCost(line);
    if (!result.ok) {
      return { ok: false, error: result.error };
    }
    lineResults.push(result.value);
    // Add to running total using the same Decimal precision — not re-parsed strings.
    runningTotal = runningTotal.plus(new Decimal(result.value.totalCostUsd));
  }

  return {
    ok: true,
    value: {
      lines: lineResults,
      totalCostUsd: toUsdString(runningTotal),
    },
  };
}
