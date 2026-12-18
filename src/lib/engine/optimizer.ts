import type Decimal from 'decimal.js';
import { getCatalog } from '../catalog/index';
import { ResultSnapshot, Workloads, type ModelCatalogEntry, type WorkloadLine } from '../validation/contracts';
import { aggregateLevers, annualize, attributeSavings, sumUsd } from './attribution';
import { priceStandardLine } from './baseline';
import { allocateBatchRequests, priceBatchRequests } from './batch';
import { DEFAULT_HIT_RATE, priceCachedRequests } from './caching';
import { computeCommittedCapacity } from './committed-capacity';
import { priceRequests, PricingDecimal, toUsdString, type PriceBand } from './pricing';
import { buildTradeoff, compareModelIdentities, getApprovedReplacementCandidates } from './replacement';
import { evaluateRouting } from './routing';
import type {
  CandidatePricingFailure, CostResult, EligibleCandidate, ModelIdentity, ModelOptimizationInput,
  OptimizationOptions, OptimizationResult, PricingLimitation, ScenarioDecision,
  TrafficSegment, UsdString, WorkloadOptimizationDecision,
} from './types';

type ReportLine = ResultSnapshot['lines'][number];
type Strategy = ScenarioDecision['strategy'];

interface ModelTraffic {
  model: ModelCatalogEntry;
  band: PriceBand;
  requests: number;
  batchEligible: number;
}

interface PricedSegment extends Omit<TrafficSegment, 'monthlyCostUsd'> {
  cost: Decimal;
  standardCost: Decimal;
  beforeCachingCost: Decimal;
}

interface PricedScenario {
  candidate?: EligibleCandidate;
  decision: ScenarioDecision;
  segments: PricedSegment[];
  cost: Decimal;
}

type ScenarioCandidate = EligibleCandidate & { evidenceId?: string };

function modelIdentity(model: ModelCatalogEntry): ModelIdentity {
  return { providerId: model.providerId, modelId: model.id };
}

function priceCohort(
  line: WorkloadLine,
  traffic: ModelTraffic,
  requests: number,
  batchEligible: boolean,
  limitations: PricingLimitation[],
  allowDiscounts: boolean,
): PricedSegment {
  const { model, band } = traffic;
  const identity = modelIdentity(model);
  const standard = priceRequests(line, requests, band.standard);
  const standardCost = standard.input.plus(standard.output);
  let best: PricedSegment = {
    ...identity,
    requests,
    batchEligible,
    rate: 'standard',
    cost: standardCost,
    standardCost,
    beforeCachingCost: standardCost,
    pricingSourceIds: band.sourceIds,
  };

  if (!allowDiscounts || requests === 0) return best;
  if (model.optimizationSupport === 'baseline_only') {
    if (line.repeatedPrefixShare > 0) {
      limitations.push({ ...identity, requests, rate: 'standard-cache', reason: 'OPTIMIZATION_UNSUPPORTED' });
    }
    if (batchEligible) limitations.push({ ...identity, requests, rate: 'batch', reason: 'OPTIMIZATION_UNSUPPORTED' });
    return best;
  }

  const considerCache = (mode: 'standard' | 'batch', uncachedCost: Decimal) => {
    if (line.repeatedPrefixShare === 0) return;
    const rate = mode === 'standard' ? 'standard-cache' : 'batch-cache';
    const cached = priceCachedRequests(line, requests, band, DEFAULT_HIT_RATE, mode);
    if (!cached.ok) {
      limitations.push({ ...identity, requests, rate, reason: cached.reason });
    } else if (cached.cost.lessThan(best.cost)) {
      best = { ...best, rate, cost: cached.cost, beforeCachingCost: uncachedCost };
    }
  };

  considerCache('standard', standardCost);
  if (!batchEligible) return best;
  const batchCost = priceBatchRequests(line, requests, band);
  if (batchCost === null) {
    limitations.push({ ...identity, requests, rate: 'batch', reason: 'NO_BATCH_SUPPORT' });
    return best;
  }
  if (batchCost.lessThan(best.cost)) {
    best = { ...best, rate: 'batch', cost: batchCost, beforeCachingCost: batchCost };
  }
  considerCache('batch', batchCost);
  return best;
}

function priceScenario(
  line: WorkloadLine,
  strategy: Strategy,
  traffic: ModelTraffic[],
  candidate?: ScenarioCandidate,
  allowDiscounts = true,
): PricedScenario {
  const segments: PricedSegment[] = [];
  const limitations: PricingLimitation[] = [];
  for (const leg of traffic) {
    const standardRequests = leg.requests - leg.batchEligible;
    if (standardRequests > 0 || leg.requests === 0) {
      segments.push(priceCohort(line, leg, standardRequests, false, limitations, allowDiscounts));
    }
    if (leg.batchEligible > 0) {
      segments.push(priceCohort(line, leg, leg.batchEligible, true, limitations, allowDiscounts));
    }
  }

  const cost = PricingDecimal.sum(0, ...segments.map(segment => segment.cost));
  return {
    candidate,
    segments,
    cost,
    decision: {
      strategy,
      ...(candidate && { candidate: modelIdentity(candidate.model), qualitySourceIds: candidate.qualityEntry.sourceIds }),
      ...(candidate?.evidenceId && { routingEvidenceId: candidate.evidenceId }),
      standardCostUsd: toUsdString(PricingDecimal.sum(0, ...segments.map(segment => segment.standardCost))),
      beforeCachingCostUsd: toUsdString(PricingDecimal.sum(0, ...segments.map(segment => segment.beforeCachingCost))),
      optimizedCostUsd: toUsdString(cost),
      unroundedCostUsd: cost.toFixed(),
      segments: segments.map(segment => ({
        providerId: segment.providerId,
        modelId: segment.modelId,
        requests: segment.requests,
        batchEligible: segment.batchEligible,
        rate: segment.rate,
        pricingSourceIds: segment.pricingSourceIds,
        monthlyCostUsd: toUsdString(segment.cost),
      })),
      pricingLimitations: limitations,
    },
  };
}

const strategyRank = { keep: 0, replace: 1, route: 2 };

function compareScenarios(left: PricedScenario, right: PricedScenario): number {
  const costDifference = left.cost.comparedTo(right.cost);
  if (costDifference !== 0) return costDifference;
  const strategyDifference = strategyRank[left.decision.strategy] - strategyRank[right.decision.strategy];
  if (strategyDifference !== 0) return strategyDifference;
  if (!left.decision.candidate || !right.decision.candidate) return 0;
  return compareModelIdentities(left.decision.candidate, right.decision.candidate);
}

function reportOptions(scenarios: PricedScenario[]): ReportLine['options'] {
  return scenarios.flatMap(({ candidate, decision }) => {
    if (!candidate) return [];
    const prefix = decision.strategy === 'route' ? 'Routing scenario. ' : 'Full replacement scenario. ';
    return [{
      ...modelIdentity(candidate.model),
      qualityTier: candidate.qualityEntry.tier,
      monthlyCostUsd: decision.optimizedCostUsd,
      tradeoff: (prefix + buildTradeoff(candidate)).slice(0, 500),
      sourceIds: [...new Set([
        ...decision.segments.flatMap(segment => segment.pricingSourceIds),
        ...candidate.qualityEntry.sourceIds,
      ])].slice(0, 20),
    }];
  }).slice(0, 3);
}

const reasons = {
  keep: 'The current model has the lowest estimated monthly cost for this workload.',
  replace: 'The selected full replacement has the lowest estimated monthly cost for this workload.',
  route: 'The selected routing split has the lowest estimated monthly cost for this workload.',
};

function optimizeLine(
  line: WorkloadLine,
  { replacementModels = [], routing: routingInput }: ModelOptimizationInput,
  committedCapacityModels: readonly ModelIdentity[],
): CostResult<{ line: ReportLine; decision: WorkloadOptimizationDecision; eligibleSpendUsd: UsdString }> {
  const current = priceStandardLine(line);
  if (!current.ok) return current;
  const routing = evaluateRouting(line, routingInput);
  if (!routing.ok) return routing;

  const currentTraffic = { model: current.value.model, band: current.value.band, requests: line.monthlyRequests };
  const baseline = priceScenario(line, 'keep', [{ ...currentTraffic, batchEligible: 0 }], undefined, false);
  const batchRequests = allocateBatchRequests(line);
  const scenarios = [priceScenario(line, 'keep', [{ ...currentTraffic, batchEligible: batchRequests }])];
  const replacements = getApprovedReplacementCandidates(line, replacementModels);
  const pricingFailures: CandidatePricingFailure[] = [];

  for (const candidate of replacements.candidates) {
    const identity = modelIdentity(candidate.model);
    const pricing = priceStandardLine({ ...line, ...identity });
    if (!pricing.ok) {
      pricingFailures.push({ ...identity, error: pricing.error });
      continue;
    }
    if (line.monthlyRequests === 0) continue;
    scenarios.push(priceScenario(line, 'replace', [{
      model: candidate.model,
      band: pricing.value.band,
      requests: line.monthlyRequests,
      batchEligible: batchRequests,
    }], candidate));
  }

  for (const { destination, band, allocation } of routing.value.candidates) {
    // Each leg receives only the batch traffic guaranteed to belong to it by the two known marginals.
    const { retainedRequests, routedRequests } = allocation;
    scenarios.push(priceScenario(line, 'route', [
      { ...currentTraffic, requests: retainedRequests, batchEligible: Math.max(0, batchRequests - routedRequests) },
      { model: destination.model, band, requests: routedRequests, batchEligible: Math.max(0, batchRequests - retainedRequests) },
    ], destination));
  }
  scenarios.sort(compareScenarios);

  const currentCostUsd = baseline.decision.optimizedCostUsd;
  const best = scenarios[0];
  const improvesBaseline = new PricingDecimal(best.decision.optimizedCostUsd).lessThan(currentCostUsd);
  const selected = improvesBaseline ? best : baseline;
  const { strategy, optimizedCostUsd } = selected.decision;
  const savingsUsd = toUsdString(new PricingDecimal(currentCostUsd).minus(optimizedCostUsd));
  const chosenModel = selected.decision.candidate;
  const routedRequests = strategy === 'route' && chosenModel
    ? selected.segments.reduce((sum, segment) => sum +
        (compareModelIdentities(segment, chosenModel) === 0 ? segment.requests : 0), 0)
    : 0;
  const eligibleCosts = selected.segments.filter(segment =>
    segment.rate === 'standard' && committedCapacityModels.some(model => compareModelIdentities(model, segment) === 0),
  );
  const eligibleSpendUsd = toUsdString(PricingDecimal.sum(0, ...eligibleCosts.map(segment => segment.cost)));

  return {
    ok: true,
    value: {
      eligibleSpendUsd,
      line: {
        workloadId: line.id,
        currentCostUsd,
        optimizedCostUsd,
        savingsUsd,
        strategy,
        primaryModelId: strategy === 'replace' ? chosenModel?.modelId ?? line.modelId : line.modelId,
        routedModelId: strategy === 'route' ? chosenModel?.modelId ?? null : null,
        routedShare: routedRequests / Math.max(1, line.monthlyRequests),
        reason: improvesBaseline ? reasons[strategy] : 'The standard baseline is the lowest cost at report precision.',
        levers: attributeSavings(currentCostUsd, selected.decision),
        options: reportOptions(scenarios),
        assumptions: strategy === 'route' ? [{
          code: 'ROUTING_ALLOCATION',
          description: `${routedRequests} monthly requests route to the verified destination. The current model retains the remainder. Only guaranteed batch overlap is priced at batch rates.`,
        }] : [],
      },
      decision: {
        workloadId: line.id,
        baseline: baseline.decision,
        selected: selected.decision,
        scenarios: scenarios.map(scenario => scenario.decision),
        routing: routing.value.result,
        replacementRejections: replacements.rejections,
        pricingFailures,
      },
    },
  };
}

const assumptions: ResultSnapshot['assumptions'] = [
  { code: 'LIST_PRICES', description: 'The baseline uses standard uncached catalog rates. The estimate uses the workload’s average input and output tokens across selected models. It excludes existing discounts, routing overhead, retries, tool charges and taxes.' },
  { code: 'CACHE_HIT_RATE', description: `Each cacheable segment uses the stated repeated prefix share and an estimated ${DEFAULT_HIT_RATE.times(100).toFixed()}% hit rate on those prefix tokens. Actual hits depend on traffic timing, cache lifetime and eviction.` },
  { code: 'BATCH_COMPATIBILITY', description: 'Batch volume rounds down to whole requests. Routed legs use the minimum guaranteed overlap with batch eligibility. Combined cache and batch rates require documented rates for the same model and price band.' },
  { code: 'ATTRIBUTION_ORDER', description: 'Savings accrue in model strategy, batch, then cache order. Later levers first absorb any earlier price premium before receiving a savings credit.' },
  { code: 'ANNUAL_VOLUME', description: 'Annual estimates use 12 months of unchanged traffic and rates.' },
  { code: 'COMMITTED_CAPACITY', description: 'Meterline’s hypothetical 20% discount applies to approved models’ remaining standard uncached spend. Eligibility comes from the caller and the discount is separate from technical savings.' },
];

export function optimizeWorkloads(
  lines: readonly WorkloadLine[],
  { byWorkload = {}, committedCapacityModels = [] }: OptimizationOptions = {},
): CostResult<OptimizationResult> {
  const workloads = Workloads.safeParse(lines);
  if (!workloads.success) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', workloadId: '', message: workloads.error.issues.map(issue =>
        `${issue.path.join('.') || 'workloads'}: ${issue.message}`,
      ).join(' | ') },
    };
  }

  const results: ReportLine[] = [];
  const decisions: WorkloadOptimizationDecision[] = [];
  const eligibleSpend: UsdString[] = [];
  for (const line of workloads.data) {
    const evaluated = optimizeLine(line, byWorkload[line.id] ?? {}, committedCapacityModels);
    if (!evaluated.ok) return evaluated;
    results.push(evaluated.value.line);
    decisions.push(evaluated.value.decision);
    eligibleSpend.push(evaluated.value.eligibleSpendUsd);
  }

  const currentMonthlyUsd = sumUsd(results.map(line => line.currentCostUsd));
  const optimizedMonthlyUsd = sumUsd(results.map(line => line.optimizedCostUsd));
  const monthlySavingsUsd = sumUsd(results.map(line => line.savingsUsd));
  const committedCapacity = computeCommittedCapacity(currentMonthlyUsd, optimizedMonthlyUsd, sumUsd(eligibleSpend));
  const result = ResultSnapshot.safeParse({
    currency: 'USD',
    currentMonthlyUsd,
    optimizedMonthlyUsd,
    monthlySavingsUsd,
    annualSavingsUsd: annualize(monthlySavingsUsd),
    committedCapacity,
    levers: aggregateLevers(results),
    lines: results,
    assumptions,
  });
  if (!result.success) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', workloadId: '', message: 'The calculated result exceeds the report contract.' },
    };
  }

  return {
    ok: true,
    value: {
      catalogVersion: getCatalog().version,
      result: result.data,
      decisions,
      annualCosts: {
        currentUsd: annualize(currentMonthlyUsd),
        optimizedUsd: annualize(optimizedMonthlyUsd),
        combinedUsd: annualize(committedCapacity.combinedMonthlyUsd),
      },
    },
  };
}
