import type { ResultSnapshot } from '../validation/contracts';
import { PricingDecimal, toUsdString, ZERO_USD } from './pricing';
import type { ScenarioDecision, UsdString } from './types';

type LeverSavings = ResultSnapshot['levers'];

export function attributeSavings(baselineCostUsd: UsdString, scenario: ScenarioDecision): LeverSavings {
  const baseline = new PricingDecimal(baselineCostUsd);
  const optimized = new PricingDecimal(scenario.optimizedCostUsd);
  const total = baseline.minus(optimized);

  // Recover intermediate price premiums before crediting the next lever.
  const model = PricingDecimal.max(0, baseline.minus(scenario.standardCostUsd));
  const afterBatch = PricingDecimal.max(model, baseline.minus(scenario.beforeCachingCostUsd));
  return {
    downgradeUsd: scenario.strategy === 'replace' ? toUsdString(model) : ZERO_USD,
    routingUsd: scenario.strategy === 'route' ? toUsdString(model) : ZERO_USD,
    batchUsd: toUsdString(afterBatch.minus(model)),
    cachingUsd: toUsdString(total.minus(afterBatch)),
  };
}

export function sumUsd(values: readonly UsdString[]): UsdString {
  return toUsdString(PricingDecimal.sum(0, ...values));
}

export function aggregateLevers(lines: readonly ResultSnapshot['lines'][number][]): LeverSavings {
  return {
    downgradeUsd: sumUsd(lines.map(line => line.levers.downgradeUsd)),
    routingUsd: sumUsd(lines.map(line => line.levers.routingUsd)),
    batchUsd: sumUsd(lines.map(line => line.levers.batchUsd)),
    cachingUsd: sumUsd(lines.map(line => line.levers.cachingUsd)),
  };
}

export function annualize(monthlyCostUsd: UsdString): UsdString {
  return toUsdString(new PricingDecimal(monthlyCostUsd).times(12));
}
