import type Decimal from 'decimal.js';
import { getCatalog, getModel } from '../catalog/index';
import { RoutingInput, type WorkloadLine } from '../validation/contracts';
import { priceStandardLine } from './baseline';
import { checkCandidateEligibility } from './eligibility';
import { priceRequests, PricingDecimal, toUsdString, ZERO_USD, type PriceBand } from './pricing';
import type { CostResult, RoutingAllocation, RoutingKeepReason, RoutingResult, RoutingResultBase } from './types';

const providerTierRank = { small: 0, mid: 1, flagship: 2 } as const;

type Verification = RoutingInput['verifiedCandidates'][number];

function candidateKey(candidate: Verification): string {
  return `${candidate.providerId}/${candidate.modelId}`;
}

interface PricedRoute {
  destination: Extract<RoutingResult, { strategy: 'route' }>['destination'];
  band: PriceBand;
  allocation: RoutingAllocation;
  routedCost: Decimal;
  totalCost: Decimal;
}

export function computeRouting(line: WorkloadLine, input?: RoutingInput): CostResult<RoutingResult> {
  const evaluated = evaluateRouting(line, input);
  return evaluated.ok ? { ok: true, value: evaluated.value.result } : evaluated;
}

export function evaluateRouting(
  line: WorkloadLine,
  input?: RoutingInput,
): CostResult<{ result: RoutingResult; candidates: PricedRoute[] }> {
  const baseline = priceStandardLine(line);
  if (!baseline.ok) return baseline;

  const { model: currentModel, band: currentBand, input: inputCost, output: outputCost } = baseline.value;
  const baselineCostUsd = toUsdString(inputCost.plus(outputCost));
  const result: RoutingResultBase = {
    workloadId: line.id,
    catalogVersion: getCatalog().version,
    baselineCostUsd,
    optimizedCostUsd: baselineCostUsd,
    savingsUsd: ZERO_USD,
    allocation: { retainedRequests: line.monthlyRequests, routedRequests: 0 },
    assumptions: [
      'Both segments use standard uncached catalog rates and the workload’s average input and output token counts.',
      'The estimate excludes batch and cache discounts, routing overhead, retries, and provider-specific token-count differences.',
    ],
    candidateDecisions: [],
  };
  const candidates: PricedRoute[] = [];
  const keep = (reason: RoutingKeepReason, inputIssues?: string[]) => ({
    ok: true as const,
    value: {
      candidates,
      result: { ...result, strategy: 'keep' as const, reason, ...(inputIssues && { inputIssues }) },
    },
  });

  if (input === undefined) return keep('NO_ROUTING_INPUT');
  const parsed = RoutingInput.safeParse(input);
  if (!parsed.success) {
    const issues = parsed.error.issues;
    const reason = issues.every(issue => issue.path[0] === 'distribution')
      ? 'INVALID_DISTRIBUTION'
      : 'INVALID_ROUTING_INPUT';
    return keep(reason, issues.map(issue =>
      `${issue.path.join('.') || 'input'}: ${issue.message}`,
    ));
  }

  const { workloadId, catalogVersion, distribution, verifiedCandidates } = parsed.data;
  if (workloadId !== line.id || catalogVersion !== result.catalogVersion) {
    return keep('INVALID_ROUTING_INPUT', ['Routing evidence must match the workload ID and catalog version.']);
  }
  const identities = new Set(verifiedCandidates.map(candidateKey));
  if (identities.size !== verifiedCandidates.length) {
    return keep('INVALID_ROUTING_INPUT', ['Each provider and model pair must have one verification entry.']);
  }

  const { routableShare, retainedShare } = distribution;
  const largerShare = PricingDecimal.max(routableShare, retainedShare);
  const smallerShare = PricingDecimal.min(routableShare, retainedShare);
  if (!new PricingDecimal(1).minus(largerShare).equals(smallerShare)) {
    return keep('INVALID_DISTRIBUTION', ['Routable and retained shares must sum to 1 in decimal arithmetic.']);
  }
  result.requestedDistribution = distribution;
  result.assumptions.push(
    'The caller supplied the traffic split. A destination requires quality evidence for the routable subset.',
    'The routable share is rounded down to whole requests. The current model handles the exact remainder.',
    'Destinations must pass the workload’s existing task and quality requirement. Provider tier indicates relative model size for this estimate.',
  );

  if (line.monthlyRequests === 0) return keep('ZERO_REQUESTS');
  const routedRequests = new PricingDecimal(line.monthlyRequests).times(routableShare).floor().toNumber();
  const retainedRequests = line.monthlyRequests - routedRequests;
  if (routedRequests === 0) return keep('NO_WHOLE_ROUTABLE_REQUESTS');
  if (retainedRequests === 0) return keep('NO_RETAINED_REQUESTS');
  const allocation = { retainedRequests, routedRequests };

  const retained = priceRequests(line, retainedRequests, currentBand.standard);
  const retainedCost = retained.input.plus(retained.output);
  let best: PricedRoute | undefined;

  // Sorted identity order makes the trace and equal-cost choice independent of approval order.
  const orderedApprovals = [...verifiedCandidates].sort((left, right) => {
    if (left.providerId !== right.providerId) return left.providerId < right.providerId ? -1 : 1;
    if (left.modelId === right.modelId) return 0;
    return left.modelId < right.modelId ? -1 : 1;
  });
  for (const verification of orderedApprovals) {
    const { providerId, modelId, taskType, qualityRequirement, evidenceId } = verification;
    const identity = { providerId, modelId };
    if (taskType !== line.taskType || qualityRequirement !== line.qualityRequirement) {
      result.candidateDecisions.push({ ...identity, decision: 'QUALITY_VERIFICATION_MISMATCH' });
      continue;
    }

    const model = getModel(providerId, modelId);
    if (!model) {
      result.candidateDecisions.push({ ...identity, decision: 'UNKNOWN_CANDIDATE' });
      continue;
    }
    const candidate = checkCandidateEligibility(line, model);
    if (typeof candidate === 'string') {
      result.candidateDecisions.push({ ...identity, decision: candidate });
      continue;
    }
    if (providerTierRank[model.providerTier] >= providerTierRank[currentModel.providerTier]) {
      result.candidateDecisions.push({ ...identity, decision: 'NOT_SMALLER' });
      continue;
    }

    const priced = priceStandardLine({ ...line, ...identity, monthlyRequests: routedRequests });
    if (!priced.ok) {
      result.candidateDecisions.push({ ...identity, decision: 'PRICING_FAILED', error: priced.error });
      continue;
    }
    const routedCost = priced.value.input.plus(priced.value.output);
    const totalCost = retainedCost.plus(routedCost);
    result.candidateDecisions.push({
      ...identity,
      decision: 'PRICED',
      monthlyCostUsd: toUsdString(totalCost),
      unroundedMonthlyCostUsd: totalCost.toFixed(),
    });
    const option = {
      destination: { ...candidate, evidenceId, pricingSourceIds: priced.value.band.sourceIds },
      band: priced.value.band,
      allocation,
      routedCost,
      totalCost,
    };
    candidates.push(option);
    if (!best || totalCost.lessThan(best.totalCost)) best = option;
  }

  if (!best) {
    const hasPricingFailure = result.candidateDecisions.some(candidate => candidate.decision === 'PRICING_FAILED');
    return keep(hasPricingFailure ? 'CANDIDATE_PRICING_FAILED' : 'NO_ELIGIBLE_CANDIDATES');
  }
  const optimizedCostUsd = toUsdString(best.totalCost);
  const savings = new PricingDecimal(baselineCostUsd).minus(optimizedCostUsd);
  if (!savings.greaterThan(0)) return keep('NOT_ECONOMICAL');

  return {
    ok: true,
    value: {
      candidates,
      result: {
        ...result,
        strategy: 'route',
        reason: 'LOWEST_COST_ROUTE',
        allocation,
        optimizedCostUsd,
        savingsUsd: toUsdString(savings),
        destination: best.destination,
        retainedCostUsd: toUsdString(retainedCost),
        routedCostUsd: toUsdString(best.routedCost),
      },
    },
  };
}
