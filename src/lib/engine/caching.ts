import type Decimal from 'decimal.js';
import type { WorkloadLine } from '../validation/contracts';
import { getLinePricing, priceTokens, PricingDecimal, toUsdString, ZERO_USD } from './pricing';
import type { CachingNotApplicableReason, CachingResult, UsdString } from './types';

/** Default share of repeated prefix tokens expected to hit cache. */
export const DEFAULT_HIT_RATE = new PricingDecimal('0.80');

const writeBillingAssumptions = {
  inclusive: 'Prefix misses are billed once at the inclusive cache-write rate.',
  surcharge: 'Prefix misses incur the standard input charge and a separate cache-write surcharge.',
  implicit: 'Prefix misses are billed at the standard input rate with zero cache-write charge.',
};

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
  if (!pricing.ok) {
    return { ...notApplicable('PRICING_FAILED'), pricingError: pricing.error };
  }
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
  if (monthlyRequests === 0) return notApplicable('ZERO_REQUESTS');
  if (repeatedPrefixShare === 0) return notApplicable('ZERO_PREFIX_SHARE');

  const { model, band } = pricing.value;
  const { cache } = band;
  if (!cache) {
    return notApplicable('NO_CACHE_SUPPORT', [
      `${model.displayName} has no supported caching estimate for this input-token range.`,
    ]);
  }
  if (cache.storageUsdPerMillionTokenHour !== null) {
    return notApplicable('STORAGE_DURATION_REQUIRED', [
      `Cache storage costs $${cache.storageUsdPerMillionTokenHour} per million token-hours. The estimate requires a storage duration.`,
    ]);
  }

  const inputTokens = new PricingDecimal(line.avgInputTokens);
  const prefixTokens = inputTokens.times(repeatedPrefixShare);
  if (prefixTokens.lessThan(cache.minPrefixTokens)) {
    return notApplicable('PREFIX_TOO_SHORT', [
      `The ${prefixTokens.toFixed()}-token prefix is below the provider minimum of ${cache.minPrefixTokens} tokens.`,
    ]);
  }

  const effectiveHitRate = PricingDecimal.max(0, PricingDecimal.min(1, hitRate));
  const monthlyPrefixTokens = prefixTokens.times(monthlyRequests);
  const monthlyHitTokens = monthlyPrefixTokens.times(effectiveHitRate);
  const monthlyMissTokens = monthlyPrefixTokens.minus(monthlyHitTokens);
  const monthlyUncachedTokens = inputTokens.minus(prefixTokens).times(monthlyRequests);
  const monthlyOutputTokens = new PricingDecimal(monthlyRequests).times(line.avgOutputTokens);

  const inputRate = band.standard.inputUsdPerMillion;
  const readCost = priceTokens(monthlyHitTokens, cache.readUsdPerMillion);
  const writeCost = priceTokens(monthlyMissTokens, cache.writeUsdPerMillion ?? '0');
  const missCost = priceTokens(monthlyMissTokens, cache.writeBilling === 'inclusive' ? '0' : inputRate);
  const uncachedCost = priceTokens(monthlyUncachedTokens, inputRate);
  const outputCost = priceTokens(monthlyOutputTokens, band.standard.outputUsdPerMillion);

  const optimizedCostUsd = toUsdString(readCost.plus(writeCost).plus(missCost).plus(uncachedCost).plus(outputCost));
  const savings = new PricingDecimal(baselineCostUsd).minus(optimizedCostUsd);
  const assumptions = [
    `Estimated cache hit rate: ${effectiveHitRate.times(100).toFixed()}% of prefix tokens. Actual hits depend on request timing, cache lifetime, and eviction.`,
    `The repeated prefix represents ${new PricingDecimal(repeatedPrefixShare).times(100).toFixed()}% of input tokens per request.`,
    writeBillingAssumptions[cache.writeBilling],
  ];

  if (!savings.greaterThan(0)) {
    return notApplicable('NOT_ECONOMICAL', [...assumptions, 'Caching produces no monthly savings at the displayed precision.']);
  }

  return {
    workloadId: line.id,
    applicable: true,
    baselineCostUsd,
    optimizedCostUsd,
    savingsUsd: toUsdString(savings),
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
