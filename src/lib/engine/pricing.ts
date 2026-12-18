import Decimal from 'decimal.js';
import { resolveWorkloadPricing } from '../catalog/index';
import type { ModelCatalogEntry, WorkloadLine } from '../validation/contracts';
import type { CostResult, UsdString } from './types';

// Allow for the catalog's 80-character rates and workload volumes up to 10^16 tokens.
export const PricingDecimal = Decimal.clone({ precision: 120, rounding: Decimal.ROUND_HALF_UP });
export const ZERO_USD: UsdString = '0.00000000';

export function toUsdString(amount: Decimal): UsdString {
  return amount.toFixed(8, Decimal.ROUND_HALF_UP);
}

export function priceTokens(tokens: Decimal, ratePerMillion: string): Decimal {
  return tokens.times(ratePerMillion).dividedBy(1_000_000);
}

export type PriceBand = ModelCatalogEntry['priceBands'][number];

export function priceRequests(line: WorkloadLine, requests: number, rates: PriceBand['standard']) {
  const volume = new PricingDecimal(requests);
  return {
    input: priceTokens(volume.times(line.avgInputTokens), rates.inputUsdPerMillion),
    output: priceTokens(volume.times(line.avgOutputTokens), rates.outputUsdPerMillion),
  };
}

export function getLinePricing(line: WorkloadLine): CostResult<{ model: ModelCatalogEntry; band: PriceBand }> {
  const quantities = [line.monthlyRequests, line.avgInputTokens, line.avgOutputTokens];
  if (quantities.some(quantity => !Number.isSafeInteger(quantity) || quantity < 0)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        workloadId: line.id,
        message: 'Requests and token counts must be non-negative safe integers.',
      },
    };
  }

  const pricing = resolveWorkloadPricing(line);
  if (!pricing.ok) {
    return { ok: false, error: { ...pricing.error, workloadId: line.id } };
  }
  return { ok: true, value: { model: pricing.model, band: pricing.band } };
}
