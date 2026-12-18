import type { ResultSnapshot } from '../validation/contracts';
import { annualize } from './attribution';
import { PricingDecimal, toUsdString } from './pricing';
import type { UsdString } from './types';

const METERLINE_DISCOUNT_SHARE = 0.2;

export function computeCommittedCapacity(
  currentMonthlyUsd: UsdString,
  optimizedMonthlyUsd: UsdString,
  eligibleSpendUsd: UsdString,
): ResultSnapshot['committedCapacity'] {
  const additionalMonthlySavingsUsd = toUsdString(new PricingDecimal(eligibleSpendUsd).times(METERLINE_DISCOUNT_SHARE));
  const combinedMonthlyUsd = toUsdString(new PricingDecimal(optimizedMonthlyUsd).minus(additionalMonthlySavingsUsd));

  return {
    assumedDiscountShare: METERLINE_DISCOUNT_SHARE,
    eligibleSpendUsd,
    additionalMonthlySavingsUsd,
    combinedMonthlyUsd,
    combinedAnnualSavingsUsd: annualize(toUsdString(new PricingDecimal(currentMonthlyUsd).minus(combinedMonthlyUsd))),
  };
}
