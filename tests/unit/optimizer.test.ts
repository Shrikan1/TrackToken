import Decimal from 'decimal.js';
import * as fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { getCatalog } from '../../src/lib/catalog';
import { computeModelOptimization, optimizeWorkloads } from '../../src/lib/engine';
import type { ModelIdentity, OptimizationOptions, RoutingInput } from '../../src/lib/engine';
import { ResultSnapshot, type ModelCatalogEntry, type WorkloadLine } from '../../src/lib/validation/contracts';

vi.mock('../../src/lib/catalog/catalog', async importOriginal => {
  const original = await importOriginal<typeof import('../../src/lib/catalog/catalog')>();
  const fable = original.RAW_CATALOG.models.find(model => model.id === 'claude-fable-5.2');
  const band = fable?.priceBands[0];
  if (!fable || band?.cache?.writeBilling !== 'inclusive') throw new Error('Missing cache test fixture');

  const missingWrite: ModelCatalogEntry = {
    ...fable,
    id: 'test-missing-batch-write',
    priceBands: [{ ...band, cache: { ...band.cache, batchWriteUsdPerMillion: null } }],
  };
  const currentBand = {
    ...band,
    standard: { inputUsdPerMillion: '0.15', outputUsdPerMillion: '1' },
    batch: null,
    cache: null,
  };
  const current: ModelCatalogEntry = { ...fable, id: 'test-current', priceBands: [currentBand] };
  const cachePremium: ModelCatalogEntry = {
    ...current,
    id: 'test-cache-premium',
    providerTier: 'small',
    priceBands: [{
      ...currentBand,
      standard: { ...currentBand.standard, inputUsdPerMillion: '0.20' },
      cache: {
        minPrefixTokens: 0,
        readUsdPerMillion: '0',
        writeBilling: 'implicit',
        writeUsdPerMillion: null,
        storageUsdPerMillionTokenHour: null,
        batchReadUsdPerMillion: null,
        batchWriteUsdPerMillion: null,
      },
    }],
  };
  const cheaperStandard: ModelCatalogEntry = {
    ...current,
    id: 'test-cheaper-standard',
    providerTier: 'small',
    priceBands: [{
      ...currentBand,
      standard: { ...currentBand.standard, inputUsdPerMillion: '0.12' },
    }],
  };
  const gap: ModelCatalogEntry = {
    ...cheaperStandard,
    id: 'test-price-gap',
    priceBands: [{ ...currentBand, maxInputTokens: 99 }],
  };
  return {
    ...original,
    RAW_CATALOG: {
      ...original.RAW_CATALOG,
      models: [...original.RAW_CATALOG.models, missingWrite, current, cachePremium, cheaperStandard, gap],
    },
  };
});

const fable: ModelIdentity = { providerId: 'anthropic', modelId: 'claude-fable-5.2' };
const mistral: ModelIdentity = { providerId: 'mistral', modelId: 'mistral-small-4' };
const haiku: ModelIdentity = { providerId: 'anthropic', modelId: 'claude-haiku-5.5' };
const luna: ModelIdentity = { providerId: 'openai', modelId: 'gpt-6-luna' };
const premium: ModelIdentity = { providerId: 'anthropic', modelId: 'test-cache-premium' };
const cheaperStandard: ModelIdentity = { providerId: 'anthropic', modelId: 'test-cheaper-standard' };
const line: WorkloadLine = {
  id: '550e8400-e29b-41d4-a716-cc0000000015',
  ...fable,
  monthlyRequests: 1_000,
  avgInputTokens: 10_000,
  avgOutputTokens: 1_000,
  taskType: 'chat',
  qualityRequirement: 'cheapest_that_works',
  repeatedPrefixShare: 0.6,
  batchEligibleShare: 0.5,
};

function routing(workload: WorkloadLine, candidates: ModelIdentity[], basisPoints = 3_000): RoutingInput {
  return {
    workloadId: workload.id,
    catalogVersion: getCatalog().version,
    distribution: { routableShare: basisPoints / 10_000, retainedShare: (10_000 - basisPoints) / 10_000 },
    verifiedCandidates: candidates.map(candidate => ({
      ...candidate,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      evidenceId: 'internal-test-evaluation',
    })),
  };
}

function optimize(lines: WorkloadLine[], options?: OptimizationOptions) {
  const optimized = optimizeWorkloads(lines, options);
  if (!optimized.ok) throw new Error(optimized.error.message);
  return optimized.value;
}

describe('unified optimizer', () => {
  it('uses the published combined inclusive rates with disjoint request cohorts', () => {
    const output = optimize([line]);
    expect(ResultSnapshot.safeParse(output.result).success).toBe(true);
    expect(output.result).toMatchObject({
      currentMonthlyUsd: '120.00000000',
      optimizedMonthlyUsd: '63.72000000',
      monthlySavingsUsd: '56.28000000',
      annualSavingsUsd: '675.36000000',
      levers: { downgradeUsd: '0.00000000', routingUsd: '0.00000000', batchUsd: '30.00000000', cachingUsd: '26.28000000' },
    });
    expect(output.decisions[0].selected.segments).toMatchObject([
      { ...fable, rate: 'standard-cache', requests: 500, monthlyCostUsd: '42.48000000' },
      { ...fable, rate: 'batch-cache', requests: 500, monthlyCostUsd: '21.24000000',
        pricingSourceIds: expect.arrayContaining(['anthropic-cache-2026-12-18', 'anthropic-batch-2026-12-18']) },
    ]);
  });

  it('uses batch input for implicit cache misses when documented batch reads exist', () => {
    const gemini = {
      ...line, providerId: 'google', modelId: 'gemini-4-neon',
      avgInputTokens: 8_192, avgOutputTokens: 0, repeatedPrefixShare: 0.5,
    };
    const output = optimize([gemini]);
    expect(output.result.optimizedMonthlyUsd).toBe('11.42784000');
    expect(output.decisions[0].selected.segments.map(segment => segment.rate)).toEqual(['standard-cache', 'batch-cache']);
  });

  it('prices batch and cache on disjoint traffic when an inclusive batch write is missing', () => {
    const workload = { ...line, modelId: 'test-missing-batch-write' };
    const output = optimize([workload]);
    expect(output.result).toMatchObject({
      optimizedMonthlyUsd: '72.48000000',
      levers: { batchUsd: '30.00000000', cachingUsd: '17.52000000' },
    });
    expect(output.decisions[0].selected).toMatchObject({
      segments: [
        { rate: 'standard-cache', requests: 500, monthlyCostUsd: '42.48000000' },
        { rate: 'batch', requests: 500, monthlyCostUsd: '30.00000000' },
      ],
      pricingLimitations: [{ rate: 'batch-cache', reason: 'NO_BATCH_CACHE_RATES', requests: 500 }],
    });
  });

  it('uses synchronous caching when it is cheaper than batching the same eligible requests', () => {
    const workload = {
      ...line, modelId: 'test-missing-batch-write',
      avgInputTokens: 4_000, avgOutputTokens: 0, repeatedPrefixShare: 1, batchEligibleShare: 1,
    };
    const output = optimize([workload]);
    expect(output.result.optimizedMonthlyUsd).toBe('8.64000000');
    expect(output.result.levers.batchUsd).toBe('0.00000000');
    expect(output.decisions[0].selected.segments).toMatchObject([{ rate: 'standard-cache', requests: 1_000 }]);
  });

  it('reprices actual routing legs and uses only the guaranteed batch overlap', () => {
    const output = optimize([line], { byWorkload: { [line.id]: { routing: routing(line, [mistral]) } } });
    expect(output.result.lines[0]).toMatchObject({
      strategy: 'route',
      primaryModelId: line.modelId,
      routedModelId: mistral.modelId,
      routedShare: 0.3,
      optimizedCostUsd: '51.60600000',
      levers: { downgradeUsd: '0.00000000', routingUsd: '35.37000000', batchUsd: '12.00000000', cachingUsd: '21.02400000' },
    });
    expect(output.decisions[0].selected.segments).toMatchObject([
      { ...fable, rate: 'standard-cache', batchEligible: false, requests: 500 },
      { ...fable, rate: 'batch-cache', batchEligible: true, requests: 200 },
      { ...mistral, rate: 'standard', batchEligible: false, requests: 300 },
    ]);
    expect(output.decisions[0].selected.routingEvidenceId).toBe('internal-test-evaluation');
    expect(JSON.stringify(output.result)).not.toContain('internal-test-evaluation');
  });

  it('calculates routing and replacement independently and attributes only the winner', () => {
    const output = optimize([line], {
      byWorkload: { [line.id]: { routing: routing(line, [mistral]), replacementModels: [mistral] } },
    });
    expect(output.result.lines[0]).toMatchObject({
      strategy: 'replace',
      routedModelId: null,
      routedShare: 0,
      optimizedCostUsd: '2.10000000',
      levers: { downgradeUsd: '117.90000000', routingUsd: '0.00000000', batchUsd: '0.00000000', cachingUsd: '0.00000000' },
    });
    expect(output.decisions[0].scenarios.map(scenario => scenario.strategy)).toEqual(['replace', 'route', 'keep']);
  });

  const premiumLine = {
    ...line, modelId: 'test-current', avgInputTokens: 4_000, avgOutputTokens: 0,
    repeatedPrefixShare: 1, batchEligibleShare: 0,
  };

  it('ranks complete replacement prices ahead of the cheapest standard replacement', () => {
    const replacementModels = [premium, cheaperStandard];
    const standard = computeModelOptimization(premiumLine, { replacementModels });
    if (!standard.ok) throw new Error(standard.error.message);
    expect(standard.value.replacement.topOptions[0].model.id).toBe(cheaperStandard.modelId);

    const output = optimize([premiumLine], { byWorkload: { [line.id]: { replacementModels } } });
    expect(output.result.lines[0]).toMatchObject({
      strategy: 'replace',
      primaryModelId: premium.modelId,
      currentCostUsd: '0.60000000',
      optimizedCostUsd: '0.16000000',
      levers: { downgradeUsd: '0.00000000', cachingUsd: '0.44000000' },
      options: [expect.objectContaining({ modelId: premium.modelId }), expect.objectContaining({ modelId: cheaperStandard.modelId })],
    });
  });

  it('evaluates a standard-price route with a premium and credits only its net cache savings', () => {
    const output = optimize([premiumLine], { byWorkload: { [line.id]: { routing: routing(premiumLine, [premium]) } } });
    expect(output.decisions[0].routing).toMatchObject({ strategy: 'keep', reason: 'NOT_ECONOMICAL' });
    expect(output.result.lines[0]).toMatchObject({
      strategy: 'route',
      optimizedCostUsd: '0.46800000',
      levers: { routingUsd: '0.00000000', cachingUsd: '0.13200000' },
    });
  });

  it('breaks equal complete costs by strategy and exact model identity independent of input order', () => {
    const workload = { ...line, repeatedPrefixShare: 0, batchEligibleShare: 0 };
    const run = (candidates: ModelIdentity[]) => optimize([workload], {
      byWorkload: { [line.id]: { replacementModels: candidates, routing: routing(workload, candidates) } },
    });
    const forward = run([haiku, luna]);
    expect(forward).toEqual(run([luna, haiku]));
    expect(forward.result.lines[0].primaryModelId).toBe(haiku.modelId);
    expect(forward.decisions[0].scenarios.slice(0, 2)).toMatchObject([
      { strategy: 'replace', candidate: haiku },
      { strategy: 'replace', candidate: luna },
    ]);
  });

  it('preserves zero spend and validates workload collections and baseline pricing', () => {
    const idle = { ...line, monthlyRequests: 0, avgInputTokens: 0, avgOutputTokens: 0 };
    expect(optimize([idle]).result).toMatchObject({
      currentMonthlyUsd: '0.00000000', optimizedMonthlyUsd: '0.00000000', annualSavingsUsd: '0.00000000',
      lines: [{ strategy: 'keep', options: [] }],
    });
    expect(optimizeWorkloads([line, line])).toMatchObject({ ok: false, error: { code: 'INVALID_INPUT' } });
    expect(optimizeWorkloads([{ ...line, modelId: 'missing' }])).toMatchObject({ ok: false, error: { code: 'UNKNOWN_MODEL' } });
  });

  it('keeps priceable alternatives available when candidate pricing and routing evidence fail', () => {
    const gap = { providerId: 'anthropic', modelId: 'test-price-gap' };
    const unavailable = { providerId: 'mistral', modelId: 'mistral-5-flash' };
    const stale = { ...routing(line, [haiku]), catalogVersion: 'stale' };
    const output = optimize([line], { byWorkload: {
      [line.id]: { routing: stale, replacementModels: [gap, unavailable, mistral] },
    } });
    expect(output.result.lines[0]).toMatchObject({ strategy: 'replace', primaryModelId: mistral.modelId });
    expect(output.decisions[0]).toMatchObject({
      routing: { reason: 'INVALID_ROUTING_INPUT' },
      replacementRejections: [{ ...unavailable, reason: 'OPTIMIZATION_UNSUPPORTED' }],
      pricingFailures: [{ ...gap, error: { code: 'NO_PRICE_BAND', workloadId: line.id } }],
    });
  });

  it('aggregates multiple lines and discounts only approved standard uncached spend', () => {
    const second = { ...line, ...mistral, id: '550e8400-e29b-41d4-a716-cc0000000016', repeatedPrefixShare: 0 };
    const output = optimize([line, second], { committedCapacityModels: [fable, mistral, mistral] });
    expect(output.result).toMatchObject({
      currentMonthlyUsd: '122.10000000',
      optimizedMonthlyUsd: '65.82000000',
      monthlySavingsUsd: '56.28000000',
      annualSavingsUsd: '675.36000000',
      committedCapacity: {
        assumedDiscountShare: 0.2,
        eligibleSpendUsd: '2.10000000',
        additionalMonthlySavingsUsd: '0.42000000',
        combinedMonthlyUsd: '65.40000000',
        combinedAnnualSavingsUsd: '680.40000000',
      },
    });
    expect(output.annualCosts).toEqual({
      currentUsd: '1465.20000000', optimizedUsd: '789.84000000', combinedUsd: '784.80000000',
    });
    expect(optimize([second]).result.committedCapacity.eligibleSpendUsd).toBe('0.00000000');
  });

  it('conserves requests, technical savings and committed savings over generated workloads', () => {
    fc.assert(fc.property(
      fc.nat(10_000), fc.nat(10_000), fc.nat(10_000), fc.nat(10_000),
      (monthlyRequests, routedBasisPoints, batchBasisPoints, prefixBasisPoints) => {
        const workload = {
          ...line, monthlyRequests, batchEligibleShare: batchBasisPoints / 10_000,
          repeatedPrefixShare: prefixBasisPoints / 10_000,
        };
        const output = optimize([workload], {
          byWorkload: { [line.id]: { routing: routing(workload, [mistral], routedBasisPoints) } },
          committedCapacityModels: [mistral, fable],
        });
        for (const scenario of output.decisions[0].scenarios) {
          expect(scenario.segments.reduce((sum, segment) => sum + segment.requests, 0)).toBe(monthlyRequests);
          const batches = scenario.segments.filter(segment => segment.rate.startsWith('batch'));
          const requestsBatched = batches.reduce((sum, segment) => sum + segment.requests, 0);
          expect(requestsBatched).toBeLessThanOrEqual(Math.floor(monthlyRequests * batchBasisPoints / 10_000));
        }
        const { currentMonthlyUsd, optimizedMonthlyUsd, monthlySavingsUsd, levers, committedCapacity } = output.result;
        expect(Decimal.sum(...Object.values(levers)).toFixed(8)).toBe(monthlySavingsUsd);
        expect(new Decimal(optimizedMonthlyUsd).plus(monthlySavingsUsd).toFixed(8)).toBe(currentMonthlyUsd);
        expect(new Decimal(committedCapacity.combinedMonthlyUsd)
          .plus(committedCapacity.additionalMonthlySavingsUsd).toFixed(8)).toBe(optimizedMonthlyUsd);
      },
    ), { seed: 20261219, numRuns: 150 });
  });
});
