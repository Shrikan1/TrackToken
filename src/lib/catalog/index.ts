/**
 * Catalog module — public API for model lookup and workload validation.
 *
 * Responsibilities:
 *  - Validate the raw catalog against the Zod schema once at module load.
 *  - Provide pure, side-effect-free lookup functions.
 *  - Enforce semantic constraints that Zod cannot express (e.g. provider/model relationship).
 *
 * This module has no framework dependencies, no network calls and no database access.
 */

import { PricingCatalog, ModelCatalogEntry, WorkloadLine } from '../validation/contracts';
import { RAW_CATALOG } from './catalog';

// ─── Catalog initialization ───────────────────────────────────────────────────

/**
 * Parse and validate the catalog at module load.
 * A schema mismatch means a developer made a data error; throw immediately so
 * it surfaces at startup rather than silently producing wrong numbers at runtime.
 */
function loadAndValidateCatalog(): PricingCatalog {
  const result = PricingCatalog.safeParse(RAW_CATALOG);
  if (!result.success) {
    // Format the first few issues for a readable startup error.
    const issues = result.error.issues
      .slice(0, 5)
      .map(i => `  ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Pricing catalog failed schema validation:\n${issues}`);
  }
  return result.data;
}

const CATALOG: PricingCatalog = loadAndValidateCatalog();

// ─── Lookup functions ─────────────────────────────────────────────────────────

/** Returns the validated catalog. The same object is returned on every call. */
export function getCatalog(): PricingCatalog {
  return CATALOG;
}

/**
 * Returns the catalog entry for a specific provider + model pair,
 * or null if the combination does not exist.
 *
 * Both IDs must match — a model belonging to a different provider is not found.
 */
export function getModel(
  providerId: string,
  modelId: string,
): ModelCatalogEntry | null {
  return (
    CATALOG.models.find(
      m => m.providerId === providerId && m.id === modelId,
    ) ?? null
  );
}

/** Returns every model offered by a given provider. */
export function getModelsByProvider(providerId: string): ModelCatalogEntry[] {
  return CATALOG.models.filter(m => m.providerId === providerId);
}

// ─── Semantic validation ──────────────────────────────────────────────────────

export type WorkloadValidationError =
  | { code: 'UNKNOWN_MODEL';    message: string }
  | { code: 'NO_PRICE_BAND';    message: string }
  | { code: 'ZERO_TOKEN_USAGE'; message: string };

/**
 * Validates a confirmed workload line against the catalog.
 *
 * Checks performed beyond Zod structural validation:
 *  1. The provider/model pair exists in the catalog.
 *  2. At least one price band covers the average input token count.
 *  3. A non-zero request count has a non-zero token count.
 *
 * Returns null when the line is valid, or a typed error describing the problem.
 * The caller decides how to surface the error; this function never throws.
 */
export function validateWorkloadAgainstCatalog(
  line: WorkloadLine,
): WorkloadValidationError | null {
  const model = getModel(line.providerId, line.modelId);

  if (!model) {
    return {
      code: 'UNKNOWN_MODEL',
      message: `Model "${line.modelId}" from provider "${line.providerId}" is not in the catalog.`,
    };
  }

  const coveringBand = selectPriceBand(model, line.avgInputTokens);
  if (!coveringBand) {
    return {
      code: 'NO_PRICE_BAND',
      message: `No price band covers ${line.avgInputTokens} input tokens for model "${line.modelId}".`,
    };
  }

  if (line.monthlyRequests > 0 && line.avgInputTokens + line.avgOutputTokens === 0) {
    return {
      code: 'ZERO_TOKEN_USAGE',
      message: 'A workload with requests > 0 must have at least one positive token count.',
    };
  }

  return null;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/**
 * Selects the price band that covers the given input token count.
 * Bands are tested in declaration order; the first matching band wins.
 * Returns null if no band covers the token count (should not happen for a
 * well-formed catalog, but guards against data errors).
 */
export function selectPriceBand(
  model: ModelCatalogEntry,
  inputTokens: number,
): ModelCatalogEntry['priceBands'][number] | null {
  for (const band of model.priceBands) {
    const withinLower = inputTokens >= band.minInputTokens;
    const withinUpper = band.maxInputTokens === null || inputTokens <= band.maxInputTokens;
    if (withinLower && withinUpper) return band;
  }
  return null;
}
