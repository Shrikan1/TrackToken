import Decimal from 'decimal.js';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { getCatalog } from '../../src/lib/catalog';
import { computeModelOptimization, computeRouting } from '../../src/lib/engine';
import type { CostResult, RoutingInput } from '../../src/lib/engine';
import type { WorkloadLine } from '../../src/lib/validation/contracts';

const line: WorkloadLine = {
  id: '550e8400-e29b-41d4-a716-cc0000000014',
  providerId: 'anthropic',
  modelId: 'claude-fable-5.2',
  monthlyRequests: 100,
  avgInputTokens: 4_000,
  avgOutputTokens: 500,
  taskType: 'chat',
  qualityRequirement: 'cheapest_that_works',
  repeatedPrefixShare: 0.5,
  batchEligibleShare: 1,
};

const mist = { providerId: 'mistral', modelId: 'mistral-small-4' };
const luna = { providerId: 'openai', modelId: 'gpt-6-luna' };
const haiku = { providerId: 'anthropic', modelId: 'claude-haiku-5.5' };

function routingInput(
  workload = line,
  destinations = [mist],
  distribution: RoutingInput['distribution'] = { routableShare: 0.29, retainedShare: 0.71 },
): RoutingInput {
  return {
    workloadId: workload.id,
    catalogVersion: getCatalog().version,
    distribution,
    verifiedCandidates: destinations.map(destination => ({
      ...destination,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      evidenceId: 'test-evaluation',
    })),
  };
}

function unwrap<T>(result: CostResult<T>): T {
  if (!result.ok) throw new Error(result.error.message);
  return result.value;
}

describe('deterministic routing', () => {
  it('prices a cross-provider split with the exact supplied allocation and separate standard charges', () => {
    expect(unwrap(computeRouting(line, routingInput()))).toMatchObject({
      strategy: 'route',
      reason: 'LOWEST_COST_ROUTE',
      catalogVersion: getCatalog().version,
      requestedDistribution: { routableShare: 0.29, retainedShare: 0.71 },
      allocation: { retainedRequests: 71, routedRequests: 29 },
      baselineCostUsd: '5.20000000',
      retainedCostUsd: '3.69200000',
      routedCostUsd: '0.02610000',
      optimizedCostUsd: '3.71810000',
      savingsUsd: '1.48190000',
      destination: {
        model: { providerId: mist.providerId, id: mist.modelId },
        qualityEntry: { taskType: 'chat', tier: 'small', sourceIds: ['mistral-pricing-2026-12-18'] },
        evidenceId: 'test-evaluation',
        pricingSourceIds: ['mistral-pricing-2026-12-18'],
      },
      candidateDecisions: [{ ...mist, decision: 'PRICED', monthlyCostUsd: '3.71810000' }],
      assumptions: expect.arrayContaining([expect.stringContaining('standard uncached catalog rates')]),
    });
  });

  it.each([
    [Number.NaN, 1],
    [Infinity, 0],
    [0, -0.1],
    [1.1, 0],
    [0.2, 0.7],
    [0.7, 0.7],
    [Number.MIN_VALUE, 1],
  ])('retains baseline for invalid shares %s and %s', (routableShare, retainedShare) => {
    const input = routingInput(line, [mist], { routableShare, retainedShare });
    expect(unwrap(computeRouting(line, input))).toMatchObject({
      strategy: 'keep',
      reason: 'INVALID_DISTRIBUTION',
      inputIssues: [expect.any(String)],
      allocation: { retainedRequests: 100, routedRequests: 0 },
      optimizedCostUsd: '5.20000000',
      savingsUsd: '0.00000000',
      candidateDecisions: [],
    });
  });

  it('keeps baseline without a supplied split', () => {
    expect(unwrap(computeRouting(line))).toMatchObject({
      strategy: 'keep',
      reason: 'NO_ROUTING_INPUT',
      allocation: { retainedRequests: 100, routedRequests: 0 },
      savingsUsd: '0.00000000',
    });
  });

  it('keeps baseline without candidate quality evidence', () => {
    expect(unwrap(computeRouting(line, routingInput(line, [])))).toMatchObject({
      strategy: 'keep', reason: 'NO_ELIGIBLE_CANDIDATES', savingsUsd: '0.00000000',
    });
  });

  it('rejects quality evidence associated with another workload or catalog version', () => {
    const input = routingInput();
    for (const mismatched of [
      { ...input, workloadId: '550e8400-e29b-41d4-a716-cc0000000099' },
      { ...input, catalogVersion: 'previous' },
    ]) {
      expect(unwrap(computeRouting(line, mismatched))).toMatchObject({
        strategy: 'keep', reason: 'INVALID_ROUTING_INPUT', candidateDecisions: [],
      });
    }
  });

  it('rejects duplicate or blank quality verifications', () => {
    const input = routingInput();
    for (const invalid of [
      { ...input, verifiedCandidates: [...input.verifiedCandidates, ...input.verifiedCandidates] },
      { ...input, verifiedCandidates: [{ ...input.verifiedCandidates[0], evidenceId: ' ' }] },
    ]) {
      expect(unwrap(computeRouting(line, invalid))).toMatchObject({
        strategy: 'keep', reason: 'INVALID_ROUTING_INPUT', inputIssues: [expect.any(String)],
      });
    }
  });

  it('keeps zero usage at zero and propagates a baseline pricing failure', () => {
    const idle = { ...line, monthlyRequests: 0, avgInputTokens: 0, avgOutputTokens: 0 };
    expect(unwrap(computeRouting(idle, routingInput(idle)))).toMatchObject({
      strategy: 'keep',
      reason: 'ZERO_REQUESTS',
      allocation: { retainedRequests: 0, routedRequests: 0 },
      baselineCostUsd: '0.00000000',
      optimizedCostUsd: '0.00000000',
    });
    expect(computeRouting({ ...line, modelId: 'missing-model' }, routingInput())).toMatchObject({
      ok: false, error: { code: 'UNKNOWN_MODEL', workloadId: line.id },
    });
    expect(computeRouting({ ...idle, monthlyRequests: 1 }, routingInput(idle))).toMatchObject({
      ok: false, error: { code: 'ZERO_TOKEN_USAGE', workloadId: line.id },
    });
  });

  it('keeps the full baseline when flooring leaves no routable request', () => {
    const lowVolume = { ...line, monthlyRequests: 3 };
    expect(unwrap(computeRouting(lowVolume, routingInput(lowVolume)))).toMatchObject({
      strategy: 'keep',
      reason: 'NO_WHOLE_ROUTABLE_REQUESTS',
      allocation: { retainedRequests: 3, routedRequests: 0 },
    });
  });

  it('keeps a fully routable distribution as a full-replacement question', () => {
    const input = routingInput(line, [mist], { routableShare: 1, retainedShare: 0 });
    expect(unwrap(computeRouting(line, input))).toMatchObject({
      strategy: 'keep',
      reason: 'NO_RETAINED_REQUESTS',
      allocation: { retainedRequests: 100, routedRequests: 0 },
    });
  });

  it.each(['must_stay_frontier', 'good_enough'] as const)('enforces the %s catalog quality gate', qualityRequirement => {
    const restricted = { ...line, qualityRequirement };
    expect(unwrap(computeRouting(restricted, routingInput(restricted, [luna])))).toMatchObject({
      strategy: 'keep',
      candidateDecisions: [{ ...luna, decision: 'NO_QUALIFYING_TASK_TIER' }],
    });
  });

  it('rejects approval of a different task or requirement even when the catalog model qualifies', () => {
    const input = routingInput();
    for (const override of [{ taskType: 'summarization' }, { qualityRequirement: 'good_enough' }] as const) {
      const verifiedCandidates = [{ ...input.verifiedCandidates[0], ...override }];
      expect(unwrap(computeRouting(line, { ...input, verifiedCandidates }))).toMatchObject({
        strategy: 'keep',
        candidateDecisions: [{ ...mist, decision: 'QUALITY_VERIFICATION_MISMATCH' }],
      });
    }
  });

  it.each([
    [{ taskType: 'code_generation' }, luna, 'NO_QUALIFYING_TASK_TIER'],
    [{ avgInputTokens: 128_000 }, luna, 'CONTEXT_LIMIT'],
    [{ avgOutputTokens: 4_097 }, luna, 'OUTPUT_LIMIT'],
    [{}, { providerId: 'mistral', modelId: 'mistral-5-flash' }, 'OPTIMIZATION_UNSUPPORTED'],
    [{}, { providerId: 'mistral', modelId: 'mistral-large-4' }, 'NOT_SMALLER'],
    [{}, { providerId: 'anthropic', modelId: 'claude-fable-5.2' }, 'CURRENT_MODEL'],
    [{}, { providerId: 'unknown', modelId: 'unknown' }, 'UNKNOWN_CANDIDATE'],
  ] as const)('traces a destination excluded by eligibility for %j', (override, destination, decision) => {
    const workload = { ...line, ...override };
    expect(unwrap(computeRouting(workload, routingInput(workload, [destination])))).toMatchObject({
      strategy: 'keep',
      reason: 'NO_ELIGIBLE_CANDIDATES',
      candidateDecisions: [{ ...destination, decision }],
    });
  });

  it('uses provider and model IDs to break exact ties independent of evidence order', () => {
    const forward = unwrap(computeRouting(line, routingInput(line, [luna, haiku])));
    const reverse = unwrap(computeRouting(line, routingInput(line, [haiku, luna])));
    expect(forward).toEqual(reverse);
    expect(forward).toMatchObject({
      strategy: 'route',
      destination: { model: { providerId: haiku.providerId, id: haiku.modelId } },
    });
  });

  it('keeps baseline when the smaller model costs more', () => {
    const workload = { ...line, providerId: 'deepseek', modelId: 'deepseek-v4.1-flash-1214' };
    const destination = { providerId: 'google', modelId: 'gemini-3.5-flash-lite' };
    expect(unwrap(computeRouting(workload, routingInput(workload, [destination])))).toMatchObject({
      strategy: 'keep', reason: 'NOT_ECONOMICAL', savingsUsd: '0.00000000',
      candidateDecisions: [{ ...destination, decision: 'PRICED' }],
    });
  });

  it('compares route and replacement against the same baseline and counts only the selected savings', () => {
    const result = unwrap(computeModelOptimization(line, { routing: routingInput(), replacementModels: [mist] }));
    expect(result).toMatchObject({
      strategy: 'replace',
      baselineCostUsd: '5.20000000',
      routing: { strategy: 'route', baselineCostUsd: '5.20000000', savingsUsd: '1.48190000' },
      replacement: { strategy: 'replace', baselineCostUsd: '5.20000000' },
    });
    expect(result.optimizedCostUsd).toBe(result.replacement.optimizedCostUsd);
    expect(result.savingsUsd).toBe(result.replacement.savingsUsd);
    expect(new Decimal(result.optimizedCostUsd).plus(result.savingsUsd).toFixed(8)).toBe(result.baselineCostUsd);
  });

  it('selects routing when none of the approved full-workload candidates pass eligibility', () => {
    const result = unwrap(computeModelOptimization(line, {
      routing: routingInput(),
      replacementModels: [{ providerId: 'mistral', modelId: 'mistral-5-flash' }],
    }));
    expect(result).toMatchObject({
      strategy: 'route',
      optimizedCostUsd: '3.71810000',
      savingsUsd: '1.48190000',
      replacement: { strategy: 'keep', eligibleCount: 0 },
    });
    expect(result.savingsUsd).toBe(result.routing.savingsUsd);
  });
});

describe('routing properties', () => {
  it('conserves requests and money across valid distributions and workload volumes', () => {
    fc.assert(fc.property(
      fc.nat(1_000_000_000),
      fc.nat(10_000),
      fc.nat(40_000),
      fc.integer({ min: 1, max: 4_000 }),
      (monthlyRequests, basisPoints, avgInputTokens, avgOutputTokens) => {
        const workload = { ...line, monthlyRequests, avgInputTokens, avgOutputTokens };
        const input = routingInput(workload, [mist], {
          routableShare: basisPoints / 10_000,
          retainedShare: (10_000 - basisPoints) / 10_000,
        });
        const result = unwrap(computeRouting(workload, input));
        expect(result).toEqual(unwrap(computeRouting(workload, input)));
        const proposed = BigInt(monthlyRequests) * BigInt(basisPoints) / BigInt(10_000);
        const shouldRoute = proposed > BigInt(0) && proposed < BigInt(monthlyRequests);
        const routed = shouldRoute ? proposed : BigInt(0);
        const retained = BigInt(monthlyRequests) - routed;
        expect(result.strategy).toBe(shouldRoute ? 'route' : 'keep');
        expect(result.allocation).toEqual({ retainedRequests: Number(retained), routedRequests: Number(routed) });

        // Independent oracle in units of $0.00000001 using the catalog snapshot’s listed rates.
        const originalRate = BigInt(800) * BigInt(avgInputTokens) + BigInt(4_000) * BigInt(avgOutputTokens);
        const routedRate = BigInt(15) * BigInt(avgInputTokens) + BigInt(60) * BigInt(avgOutputTokens);
        const baseline = BigInt(monthlyRequests) * originalRate;
        const optimized = retained * originalRate + routed * routedRate;
        expect(result.baselineCostUsd).toBe(new Decimal(baseline.toString()).div(1e8).toFixed(8));
        expect(result.optimizedCostUsd).toBe(new Decimal(optimized.toString()).div(1e8).toFixed(8));
        expect(result.savingsUsd).toBe(new Decimal((baseline - optimized).toString()).div(1e8).toFixed(8));
      },
    ), { seed: 20261218, numRuns: 250 });
  });

  it('keeps the current allocation when shares fail to exhaust or overcommit traffic', () => {
    const invalidShares = fc.tuple(fc.nat(1_000), fc.nat(1_000)).filter(([a, b]) => a + b !== 1_000);
    fc.assert(fc.property(invalidShares, ([a, b]) => {
      const input = routingInput(line, [mist], { routableShare: a / 1_000, retainedShare: b / 1_000 });
      expect(unwrap(computeRouting(line, input))).toMatchObject({
        strategy: 'keep',
        reason: 'INVALID_DISTRIBUTION',
        allocation: { retainedRequests: line.monthlyRequests, routedRequests: 0 },
        savingsUsd: '0.00000000',
      });
    }), { seed: 20261218, numRuns: 100 });
  });
});
