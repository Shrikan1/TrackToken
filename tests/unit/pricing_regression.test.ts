import { describe, expect, it, vi } from 'vitest';
import { getCatalog, getModel } from '../../src/lib/catalog';
import {
  computeBatch, computeCaching, computeLineCost, computeModelOptimization, computeReplacement, computeRouting,
  optimizeWorkloads,
} from '../../src/lib/engine';
import type { EligibleCandidate } from '../../src/lib/engine';
import type { ModelCatalogEntry, WorkloadLine } from '../../src/lib/validation/contracts';

vi.mock('../../src/lib/catalog/catalog', async importOriginal => {
  const catalogModule = await importOriginal<typeof import('../../src/lib/catalog/catalog')>();
  const { RAW_CATALOG } = catalogModule;
  const surcharge = {
    minPrefixTokens: 1_024,
    readUsdPerMillion: '0.10',
    writeBilling: 'surcharge' as const,
    writeUsdPerMillion: '0.50',
    storageUsdPerMillionTokenHour: null,
    batchReadUsdPerMillion: null,
    batchWriteUsdPerMillion: null,
  };
  const band: ModelCatalogEntry['priceBands'][number] = {
    minInputTokens: 0,
    maxInputTokens: null,
    standard: { inputUsdPerMillion: '2', outputUsdPerMillion: '10' },
    batch: { inputUsdPerMillion: '1', outputUsdPerMillion: '5' },
    cache: surcharge,
    sourceIds: ['openai-pricing-2026-12-18'],
  };
  const surchargeModel: ModelCatalogEntry = {
    id: 'test-surcharge',
    providerId: 'openai',
    displayName: 'Test surcharge',
    providerTier: 'small',
    maxContextTokens: 10_000_000,
    maxOutputTokens: 10_000,
    priceBands: [band],
    quality: [{ taskType: 'chat', tier: 'small', note: 'Test fixture.', sourceIds: band.sourceIds }],
    pricingNotes: [],
    optimizationSupport: 'supported',
  };
  const models: ModelCatalogEntry[] = [
    ...RAW_CATALOG.models,
    surchargeModel,
    {
      ...surchargeModel,
      id: 'test-storage',
      priceBands: [{
        ...band,
        cache: { ...surcharge, storageUsdPerMillionTokenHour: '1' },
      }],
    },
    { ...surchargeModel, id: 'test-price-gap', priceBands: [{ ...band, maxInputTokens: 3_999 }] },
    {
      ...surchargeModel,
      id: 'test-high-precision',
      priceBands: [{
        ...band,
        standard: { inputUsdPerMillion: '12.345678901234567890123456789', outputUsdPerMillion: '10' },
      }],
    },
    {
      ...surchargeModel,
      id: 'test-small-prices',
      priceBands: [{
        ...band,
        standard: { inputUsdPerMillion: '0.005', outputUsdPerMillion: '0.005' },
        batch: { inputUsdPerMillion: '0.0025', outputUsdPerMillion: '0.0025' },
      }],
    },
  ];
  const tinyRates = [
    { id: 'test-route-current', input: '0.026', providerTier: 'mid' },
    { id: 'test-route-01', input: '0.008', providerTier: 'small' },
    { id: 'test-route-02', input: '0.006', providerTier: 'small' },
    { id: 'test-route-faint', input: '0.025', providerTier: 'small' },
    { id: 'test-route-tie', input: '0.014', providerTier: 'small' },
  ] as const;
  for (const rate of tinyRates) {
    models.push({
      ...surchargeModel,
      id: rate.id,
      providerTier: rate.providerTier,
      priceBands: [{
        ...band,
        standard: { inputUsdPerMillion: rate.input, outputUsdPerMillion: '0' },
        cache: null,
        batch: null,
      }],
    });
  }
  return { ...catalogModule, RAW_CATALOG: { ...RAW_CATALOG, models } };
});

const line: WorkloadLine = {
  id: '550e8400-e29b-41d4-a716-cc0000000013',
  providerId: 'openai',
  modelId: 'gpt-6.2-sol',
  monthlyRequests: 10_000,
  avgInputTokens: 4_000,
  avgOutputTokens: 500,
  taskType: 'chat',
  qualityRequirement: 'cheapest_that_works',
  repeatedPrefixShare: 0.5,
  batchEligibleShare: 0.5,
};

function routingInput(workload: WorkloadLine, ...modelIds: string[]) {
  return {
    workloadId: workload.id,
    catalogVersion: getCatalog().version,
    distribution: { routableShare: 0.5, retainedShare: 0.5 },
    verifiedCandidates: modelIds.map(modelId => ({
      providerId: 'openai',
      modelId,
      taskType: workload.taskType,
      qualityRequirement: workload.qualityRequirement,
      evidenceId: 'test-evaluation',
    })),
  };
}

function priceSplit(workload: WorkloadLine, ...modelIds: string[]) {
  return computeRouting(workload, routingInput(workload, ...modelIds));
}

describe('pricing edge cases with isolated catalog fixtures', () => {
  it('adds a true write surcharge to the standard charge for four million miss tokens', () => {
    const result = computeCaching({ ...line, modelId: 'test-surcharge' }, '130.00000000');
    expect(result).toMatchObject({
      applicable: true,
      optimizedCostUsd: '101.60000000',
      savingsUsd: '28.40000000',
      breakdown: {
        readCostUsd: '1.60000000',
        writeCostUsd: '2.00000000',
        missCostUsd: '8.00000000',
        uncachedCostUsd: '40.00000000',
        outputCostUsd: '50.00000000',
      },
    });
  });

  it('preserves the baseline for a cache with storage pricing and unknown duration', () => {
    const result = computeCaching({ ...line, modelId: 'test-storage' }, '130.00000000');
    expect(result).toMatchObject({
      applicable: false,
      notApplicableReason: 'STORAGE_DURATION_REQUIRED',
      optimizedCostUsd: '130.00000000',
      savingsUsd: '0.00000000',
    });
    expect(result.breakdown).toBeUndefined();
    expect(result.assumptions[0]).toContain('$1 per million token-hours');
  });

  it.each([
    ['missing-model', 'UNKNOWN_MODEL'],
    ['test-price-gap', 'NO_PRICE_BAND'],
  ])('diagnoses %s in both standalone estimates', (modelId, code) => {
    const unpriceable = { ...line, modelId };
    for (const result of [computeCaching(unpriceable, '130.00000000'), computeBatch(unpriceable, '130.00000000')]) {
      expect(result).toMatchObject({
        applicable: false,
        notApplicableReason: 'PRICING_FAILED',
        pricingError: { code, workloadId: line.id, message: expect.stringContaining(modelId) },
        optimizedCostUsd: '130.00000000',
        savingsUsd: '0.00000000',
      });
    }
  });

  it('surfaces candidate pricing failures while ranking a priceable candidate', () => {
    const baseline = computeLineCost(line);
    const priceGap = getModel('openai', 'test-price-gap');
    const mistral = getModel('mistral', 'mistral-large-4');
    if (!baseline.ok || !priceGap || !mistral) throw new Error('Missing test pricing fixture');
    const candidates: EligibleCandidate[] = [priceGap, mistral].map(model => ({
      model,
      qualityEntry: model.quality[0],
    }));

    const result = computeReplacement(line, baseline.value, candidates);
    expect(result).toMatchObject({
      strategy: 'replace',
      eligibleCount: 2,
      cheaperCount: 1,
      optimizedCostUsd: '38.50000000',
      pricingFailures: [{
        providerId: 'openai',
        modelId: 'test-price-gap',
        error: { code: 'NO_PRICE_BAND', workloadId: line.id },
      }],
    });
    expect(result.topOptions.map(option => option.model.id)).toEqual(['mistral-large-4']);
  });

  it('retains underlying pricing diagnostics with or without a viable routing candidate', () => {
    expect(priceSplit(line, 'test-price-gap')).toMatchObject({
      ok: true,
      value: {
        strategy: 'keep',
        reason: 'CANDIDATE_PRICING_FAILED',
        allocation: { retainedRequests: 10_000, routedRequests: 0 },
        candidateDecisions: [{
          providerId: 'openai',
          modelId: 'test-price-gap',
          decision: 'PRICING_FAILED',
          error: { code: 'NO_PRICE_BAND', workloadId: line.id, message: expect.stringContaining('test-price-gap') },
        }],
      },
    });
    expect(priceSplit(line, 'test-price-gap', 'gpt-6-luna')).toMatchObject({
      ok: true,
      value: {
        strategy: 'route',
        destination: { model: { id: 'gpt-6-luna' } },
        candidateDecisions: [
          { modelId: 'gpt-6-luna', decision: 'PRICED' },
          { modelId: 'test-price-gap', decision: 'PRICING_FAILED', error: { code: 'NO_PRICE_BAND' } },
        ],
      },
    });
  });

  const tinyLine = {
    ...line,
    modelId: 'test-route-current',
    monthlyRequests: 2,
    avgInputTokens: 1,
    avgOutputTokens: 0,
  };

  it('ranks unrounded route costs and rounds after adding the two segments', () => {
    expect(priceSplit(tinyLine, 'test-route-01', 'test-route-02')).toMatchObject({
      ok: true,
      value: {
        strategy: 'route',
        destination: { model: { id: 'test-route-02' } },
        candidateDecisions: [
          { modelId: 'test-route-01', monthlyCostUsd: '0.00000003', unroundedMonthlyCostUsd: '0.000000034' },
          { modelId: 'test-route-02', monthlyCostUsd: '0.00000003', unroundedMonthlyCostUsd: '0.000000032' },
        ],
        retainedCostUsd: '0.00000003',
        routedCostUsd: '0.00000001',
        optimizedCostUsd: '0.00000003',
        baselineCostUsd: '0.00000005',
        savingsUsd: '0.00000002',
      },
    });
  });

  it('keeps baseline when a split cannot save money at displayed precision', () => {
    expect(priceSplit(tinyLine, 'test-route-faint')).toMatchObject({
      ok: true,
      value: {
        strategy: 'keep',
        reason: 'NOT_ECONOMICAL',
        allocation: { retainedRequests: 2, routedRequests: 0 },
        optimizedCostUsd: '0.00000005',
        savingsUsd: '0.00000000',
      },
    });
  });

  it('selects the single-model replacement when both approved scenarios save the same amount', () => {
    expect(computeModelOptimization(tinyLine, {
      routing: routingInput(tinyLine, 'test-route-02'),
      replacementModels: [{ providerId: 'openai', modelId: 'test-route-tie' }],
    })).toMatchObject({
      ok: true,
      value: {
        strategy: 'replace',
        savingsUsd: '0.00000002',
        routing: { strategy: 'route', savingsUsd: '0.00000002' },
        replacement: { strategy: 'replace', savingsUsd: '0.00000002' },
      },
    });
  });

  it('preserves the unified baseline when a raw saving disappears at report precision', () => {
    expect(optimizeWorkloads([tinyLine], { byWorkload: {
      [tinyLine.id]: { replacementModels: [{ providerId: 'openai', modelId: 'test-route-faint' }] },
    } })).toMatchObject({
      ok: true,
      value: {
        result: {
          monthlySavingsUsd: '0.00000000',
          lines: [{ strategy: 'keep', optimizedCostUsd: '0.00000005' }],
        },
        decisions: [{
          selected: { strategy: 'keep', unroundedCostUsd: '0.000000052' },
          scenarios: [
            { strategy: 'replace', unroundedCostUsd: '0.00000005' },
            { strategy: 'keep', unroundedCostUsd: '0.000000052' },
          ],
        }],
      },
    });
  });

  it('preserves eight decimal places at the largest supported workload volume', () => {
    expect(computeLineCost({
      ...line,
      modelId: 'test-high-precision',
      monthlyRequests: 1_000_000_000,
      avgInputTokens: 10_000_000,
      avgOutputTokens: 0,
    })).toMatchObject({ ok: true, value: { totalCostUsd: '123456789012.34567890' } });
  });

  it('rounds a batch total after combining its unrounded charges', () => {
    const smallLine = {
      ...line,
      modelId: 'test-small-prices',
      monthlyRequests: 1,
      avgInputTokens: 1,
      avgOutputTokens: 1,
      batchEligibleShare: 1,
    };
    expect(computeLineCost(smallLine)).toMatchObject({ ok: true, value: { totalCostUsd: '0.00000001' } });
    expect(computeBatch(smallLine, '0.00000001')).toMatchObject({
      applicable: false,
      notApplicableReason: 'NOT_ECONOMICAL',
      optimizedCostUsd: '0.00000001',
      savingsUsd: '0.00000000',
    });
  });
});
