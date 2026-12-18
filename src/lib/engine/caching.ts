import type Decimal from 'decimal.js';
import type { WorkloadLine } from '../validation/contracts';
import { getLinePricing, priceTokens, PricingDecimal, toUsdString, ZERO_USD, type PriceBand } from './pricing';
import type { CachingNotApplicableReason, CachingResult, UnavailableCachePricing, UsdString } from './types';

/** Default share of repeated prefix tokens expected to hit cache. */
export const DEFAULT_HIT_RATE = new PricingDecimal('0.80');

const writeBillingAssumptions = {
  inclusive: 'Prefix misses are billed once at the inclusive cache-write rate.',
  surcharge: 'Prefix misses incur the standard input charge and a separate cache-write surcharge.',
  implicit: 'Prefix misses are billed at the standard input rate with zero cache-write charge.',
};

export function priceCachedRequests(
  line: WorkloadLine,
  requests: number,
  band: PriceBand,
  hitRate: Decimal = DEFAULT_HIT_RATE,
  mode: 'standard' | 'batch' = 'standard',
) {
  const unavailable = (reason: UnavailableCachePricing, assumptions: string[] = []) =>
    ({ ok: false as const, reason, assumptions });
  if (requests === 0) return unavailable('ZERO_REQUESTS');
  if (line.repeatedPrefixShare === 0) return unavailable('ZERO_PREFIX_SHARE');

  const { cache } = band;
  if (!cache) return unavailable('NO_CACHE_SUPPORT');
  if (cache.storageUsdPerMillionTokenHour !== null) {
    return unavailable('STORAGE_DURATION_REQUIRED', [
      `Cache storage costs $${cache.storageUsdPerMillionTokenHour} per million token-hours. The estimate requires a storage duration.`,
    ]);
  }

  const inputTokens = new PricingDecimal(line.avgInputTokens);
  const prefixTokens = inputTokens.times(line.repeatedPrefixShare);
  if (prefixTokens.lessThan(cache.minPrefixTokens)) {
    return unavailable('PREFIX_TOO_SHORT', [
      `The ${prefixTokens.toFixed()}-token prefix is below the provider minimum of ${cache.minPrefixTokens} tokens.`,
    ]);
  }

  const rates = mode === 'batch' ? band.batch : band.standard;
  const readRate = mode === 'batch' ? cache.batchReadUsdPerMillion : cache.readUsdPerMillion;
  const writeRate = mode === 'batch' ? cache.batchWriteUsdPerMillion : cache.writeUsdPerMillion;
  if (!rates || readRate === null || (cache.writeBilling !== 'implicit' && writeRate === null)) {
    return unavailable('NO_BATCH_CACHE_RATES');
  }

  const effectiveHitRate = PricingDecimal.max(0, PricingDecimal.min(1, hitRate));
  const monthlyPrefixTokens = prefixTokens.times(requests);
  const monthlyHitTokens = monthlyPrefixTokens.times(effectiveHitRate);
  const monthlyMissTokens = monthlyPrefixTokens.minus(monthlyHitTokens);
  const monthlyUncachedTokens = inputTokens.minus(prefixTokens).times(requests);
  const monthlyOutputTokens = new PricingDecimal(requests).times(line.avgOutputTokens);

  const inputRate = rates.inputUsdPerMillion;
  const readCost = priceTokens(monthlyHitTokens, readRate);
  const writeCost = priceTokens(monthlyMissTokens, writeRate ?? '0');
  const missCost = priceTokens(monthlyMissTokens, cache.writeBilling === 'inclusive' ? '0' : inputRate);
  const uncachedCost = priceTokens(monthlyUncachedTokens, inputRate);
  const outputCost = priceTokens(monthlyOutputTokens, rates.outputUsdPerMillion);
  const assumptions = [
    `Estimated cache hit rate: ${effectiveHitRate.times(100).toFixed()}% of prefix tokens. Actual hits depend on request timing, cache lifetime, and eviction.`,
    `The repeated prefix represents ${new PricingDecimal(line.repeatedPrefixShare).times(100).toFixed()}% of input tokens per request.`,
    mode === 'batch' && cache.writeBilling !== 'inclusive'
      ? 'Prefix misses use the batch input rate, plus a separate write fee when the catalog specifies one.'
      : writeBillingAssumptions[cache.writeBilling],
  ];

  return {
    ok: true as const,
    cost: readCost.plus(writeCost).plus(missCost).plus(uncachedCost).plus(outputCost),
    breakdown: {
      readCostUsd: toUsdString(readCost),
      writeCostUsd: toUsdString(writeCost),
      missCostUsd: toUsdString(missCost),
      uncachedCostUsd: toUsdString(uncachedCost),
      outputCostUsd: toUsdString(outputCost),
    },
    assumptions,
  };
}

/** Estimate standalone monthly caching savings against the supplied standard baseline. */
export function computeCaching(
  line: WorkloadLine,
  baselineCostUsd: UsdString,
  hitRate: Decimal = DEFAULT_HIT_RATE,
): CachingResult {
  const notApplicable = (
    reason: CachingNotApplicableReason,
    assumptions: string[] = [],
  ): CachingResult => ({
    workloadId: line.id,
    applicable: false,
    baselineCostUsd,
    optimizedCostUsd: baselineCostUsd,
    savingsUsd: ZERO_USD,
    notApplicableReason: reason,
    assumptions,
  });

  const pricing = getLinePricing(line);
  if (!pricing.ok) return { ...notApplicable('PRICING_FAILED'), pricingError: pricing.error };
  const { repeatedPrefixShare, monthlyRequests } = line;
  if (!hitRate.isFinite() || !(repeatedPrefixShare >= 0 && repeatedPrefixShare <= 1)) {
    return {
      ...notApplicable('PRICING_FAILED'),
      pricingError: {
        code: 'INVALID_INPUT',
        workloadId: line.id,
        message: 'The cache hit rate must be finite and the repeated prefix share must be between 0 and 1.',
      },
    };
  }

  const { model, band } = pricing.value;
  const priced = priceCachedRequests(line, monthlyRequests, band, hitRate);
  if (!priced.ok) {
    if (priced.reason === 'NO_CACHE_SUPPORT' || priced.reason === 'NO_BATCH_CACHE_RATES') {
      return notApplicable('NO_CACHE_SUPPORT', [
        `${model.displayName} has no supported caching estimate for this input-token range.`,
      ]);
    }
    return notApplicable(priced.reason, priced.assumptions);
  }

  const optimizedCostUsd = toUsdString(priced.cost);
  const savings = new PricingDecimal(baselineCostUsd).minus(optimizedCostUsd);
  if (!savings.greaterThan(0)) {
    return notApplicable('NOT_ECONOMICAL', [...priced.assumptions, 'Caching produces no monthly savings at the displayed precision.']);
  }

  return {
    workloadId: line.id,
    applicable: true,
    baselineCostUsd,
    optimizedCostUsd,
    savingsUsd: toUsdString(savings),
    breakdown: priced.breakdown,
    assumptions: priced.assumptions,
  };
}
