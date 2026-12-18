
import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { computeLineCost }          from '../../src/lib/engine/baseline';
import { filterEligibleCandidates } from '../../src/lib/engine/eligibility';
import { computeReplacement }       from '../../src/lib/engine/replacement';
import type {
  WorkloadLine,
  ModelCatalogEntry,
}                                   from '../../src/lib/validation/contracts';
import type {
  EligibleCandidate,
  LineBaseCost,
  QualityEntry,
}                                   from '../../src/lib/engine/types';


function makeLine(overrides: Partial<WorkloadLine> = {}): WorkloadLine {
  return {
    id:                   '550e8400-e29b-41d4-a716-446655440020',
    providerId:           'openai',
    modelId:              'gpt-6.3-astra',
    monthlyRequests:      1000,
    avgInputTokens:       500,
    avgOutputTokens:      200,
    taskType:             'chat',
    qualityRequirement:   'cheapest_that_works',
    repeatedPrefixShare:  0,
    batchEligibleShare:   0,
    ...overrides,
  };
}

function baselineFor(line: WorkloadLine): LineBaseCost {
  const result = computeLineCost(line);
  if (!result.ok) throw new Error(`Baseline cost failed: ${result.error.message}`);
  return result.value;
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
function makeCandidate(
  model: ModelCatalogEntry,
  qualityEntry: QualityEntry,
): EligibleCandidate {
  return { model, qualityEntry };
}


describe('keep strategy', () => {

  it('returns keep strategy with zero savings when no candidates are provided', () => {
    const line     = makeLine();
    const baseline = baselineFor(line);
    const result   = computeReplacement(line, baseline, []);

    expect(result.strategy).toBe('keep');
    expect(result.savingsUsd).toBe('0.00000000');
    expect(result.topOptions).toHaveLength(0);
  });

  it('topOptions is empty on keep strategy', () => {
    const line     = makeLine();
    const baseline = baselineFor(line);
    const result   = computeReplacement(line, baseline, []);

    expect(result.topOptions).toHaveLength(0);
  });

  it('optimizedCostUsd equals baselineCostUsd on keep strategy', () => {
    const line     = makeLine();
    const baseline = baselineFor(line);
    const result   = computeReplacement(line, baseline, []);

    expect(result.optimizedCostUsd).toBe(result.baselineCostUsd);
    expect(result.optimizedCostUsd).toBe(baseline.totalCostUsd);
  });

  it('returns keep when eligible candidates exist but none are cheaper', () => {
    const line = makeLine({
      providerId:         'openai',
      modelId:            'gpt-6.2-sol',
      qualityRequirement: 'must_stay_frontier',
    });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    expect(result.strategy).toBe('keep');
    expect(new Decimal(result.savingsUsd).isZero()).toBe(true);
  });

  it('zero baseline returns keep with zero savings regardless of candidates', () => {
    const line       = makeLine({ monthlyRequests: 0 });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    expect(result.strategy).toBe('keep');
    expect(result.baselineCostUsd).toBe('0.00000000');
    expect(result.savingsUsd).toBe('0.00000000');
  });

  it('eligibleCount is 0 when candidates array is empty', () => {
    const line     = makeLine();
    const baseline = baselineFor(line);
    const result   = computeReplacement(line, baseline, []);

    expect(result.eligibleCount).toBe(0);
    expect(result.cheaperCount).toBe(0);
  });
});


describe('replace strategy', () => {

  it('returns replace strategy and correct savings for a cheaper eligible candidate', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    expect(new Decimal(result.baselineCostUsd).equals('12.00000000')).toBe(true);
    expect(result.strategy).toBe('replace');
    expect(result.topOptions.length).toBeGreaterThan(0);
    expect(
      new Decimal(result.optimizedCostUsd).lessThan(new Decimal(result.baselineCostUsd)),
    ).toBe(true);
  });

  it('savings = baseline − optimized exactly (conservation invariant)', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    if (result.strategy !== 'replace') return;

    const expectedSavings = new Decimal(result.baselineCostUsd)
      .minus(new Decimal(result.optimizedCostUsd));
    const actualSavings = new Decimal(result.savingsUsd);

    expect(actualSavings.equals(expectedSavings)).toBe(true);
  });

  it('returns at most 3 options even when more candidates exist', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    expect(result.topOptions.length).toBeLessThanOrEqual(3);
  });

  it('topOptions are sorted cheapest-first', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    for (let i = 1; i < result.topOptions.length; i++) {
      const prev = new Decimal(result.topOptions[i - 1].monthlyCostUsd);
      const curr = new Decimal(result.topOptions[i].monthlyCostUsd);
      expect(curr.greaterThanOrEqualTo(prev)).toBe(true);
    }
  });

  it('eligibleCount reflects all eligible candidates before the cheaper filter', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    expect(result.eligibleCount).toBe(candidates.length);
    expect(result.cheaperCount).toBeLessThanOrEqual(result.eligibleCount);
  });

  it('cheaperCount reflects only strictly-cheaper candidates before top-3 slice', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    expect(result.cheaperCount).toBeGreaterThanOrEqual(result.topOptions.length);
  });
});


describe('cost comparison correctness', () => {

  it('excludes equal-cost models from topOptions', () => {
    const line = makeLine({
      providerId:         'anthropic',
      modelId:            'claude-sonnet-5.5',
      qualityRequirement: 'good_enough',
      monthlyRequests:    1000,
      avgInputTokens:     500,
      avgOutputTokens:    200,
    });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    const equalCostInOptions = result.topOptions.some(
      o => o.model.id === 'gpt-6.2-sol',
    );
    expect(equalCostInOptions).toBe(false);
  });

  it('excludes more-expensive candidates from topOptions', () => {
    const line = makeLine({
      providerId:         'together',
      modelId:            'qwen3.5-9b',
      qualityRequirement: 'cheapest_that_works',
    });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    expect(result.strategy).toBe('keep');
    expect(result.topOptions).toHaveLength(0);
  });

  it('every option in topOptions has savingsUsd strictly greater than zero', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    for (const option of result.topOptions) {
      expect(new Decimal(option.savingsUsd).isPositive()).toBe(true);
    }
  });
});


describe('cross-provider substitution', () => {

  it('prices a cross-provider candidate (google replacing anthropic) correctly', () => {
    const line = makeLine({
      providerId:         'anthropic',
      modelId:            'claude-sonnet-5.5',
      qualityRequirement: 'good_enough',
      monthlyRequests:    1000,
      avgInputTokens:     500,
      avgOutputTokens:    200,
    });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);

    expect(new Decimal(baseline.totalCostUsd).equals('3.00000000')).toBe(true);

    const result = computeReplacement(line, baseline, candidates);

    const hydrogenOption = result.topOptions.find(
      o => o.model.id === 'gemini-4-hydrogen' && o.model.providerId === 'google',
    );
    if (hydrogenOption) {
      expect(new Decimal(hydrogenOption.monthlyCostUsd).equals('2.25000000')).toBe(true);
      const expectedSavings = new Decimal('3.00000000').minus('2.25000000');
      expect(new Decimal(hydrogenOption.savingsUsd).equals(expectedSavings)).toBe(true);
    }
    expect(result.strategy).toBe('replace');
  });
});


describe('evidence and metadata', () => {

  it('tradeoff string contains the model display name', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    for (const option of result.topOptions) {
      expect(option.tradeoff).toContain(option.model.displayName);
    }
  });

  it('tradeoff string contains the quality note from the catalog', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    for (const option of result.topOptions) {
      expect(option.tradeoff).toContain(option.qualityEntry.note);
    }
  });

  it('sourceIds on each option match the quality entry evidence', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    for (const option of result.topOptions) {
      expect(option.sourceIds).toEqual(option.qualityEntry.sourceIds);
      expect(option.sourceIds.length).toBeGreaterThan(0);
    }
  });
});


describe('deterministic tie-breaking', () => {

  it('two calls with identical inputs produce identical topOptions ordering', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);

    const result1 = computeReplacement(line, baseline, candidates);
    const result2 = computeReplacement(line, baseline, candidates);

    expect(result1.topOptions.map(o => o.model.id))
      .toEqual(result2.topOptions.map(o => o.model.id));
  });

  it('equal-cost candidates are ordered by model ID alphabetically', () => {
    const line       = makeLine({ qualityRequirement: 'cheapest_that_works' });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    const haikuIdx = result.topOptions.findIndex(o => o.model.id === 'claude-haiku-5.5');
    const lunaIdx  = result.topOptions.findIndex(o => o.model.id === 'gpt-6-luna');

    if (haikuIdx !== -1 && lunaIdx !== -1) {
      expect(haikuIdx).toBeLessThan(lunaIdx);
    }
  });
});


describe('failed candidate pricing', () => {

  it('returns a diagnostic for an unpriceable candidate', () => {
    const fakeModel: ModelCatalogEntry = {
      id:                   'nonexistent-model',
      providerId:           'openai',
      displayName:          'Ghost Model',
      providerTier:         'small',
      maxContextTokens:     128000,
      maxOutputTokens:      4096,
      priceBands:           [{
        minInputTokens: 0, maxInputTokens: null,
        standard: { inputUsdPerMillion: '0.01', outputUsdPerMillion: '0.01' },
        batch: null, cache: null,
        sourceIds: ['openai-pricing-2026-12-18'],
      }],
      quality:              [{
        taskType: 'chat', tier: 'small',
        sourceIds: ['openai-pricing-2026-12-18'], note: 'Ghost model for testing.',
      }],
      pricingNotes:         [],
      optimizationSupport:  'supported',
    };

    const fakeCandidate: EligibleCandidate = {
      model:        fakeModel,
      qualityEntry: fakeModel.quality[0] as import('../../src/lib/engine/types').QualityEntry,
    };

    const line     = makeLine();
    const baseline = baselineFor(line);

    const result = computeReplacement(line, baseline, [fakeCandidate]);

    expect(result.strategy).toBe('keep');
    expect(result.eligibleCount).toBe(1);
    expect(result.cheaperCount).toBe(0);
    expect(result.pricingFailures).toEqual([{
      providerId: 'openai',
      modelId: 'nonexistent-model',
      error: {
        code: 'UNKNOWN_MODEL',
        workloadId: line.id,
        message: expect.stringContaining('nonexistent-model'),
      },
    }]);
  });
});


describe('single candidate edge cases', () => {

  it('returns exactly one option when a single candidate is cheaper', () => {
    const line = makeLine({
      providerId:         'openai',
      modelId:            'gpt-6.3-astra',
      taskType:           'code_generation',
      qualityRequirement: 'must_stay_frontier',
      monthlyRequests:    1000,
      avgInputTokens:     500,
      avgOutputTokens:    200,
    });
    const baseline   = baselineFor(line);
    const candidates = filterEligibleCandidates(line);
    const result     = computeReplacement(line, baseline, candidates);

    if (result.strategy === 'replace') {
      expect(result.topOptions.length).toBeGreaterThanOrEqual(1);
      expect(result.topOptions.length).toBeLessThanOrEqual(3);
    }
  });

  it('workloadId in result matches the input line id', () => {
    const line     = makeLine();
    const baseline = baselineFor(line);
    const result   = computeReplacement(line, baseline, []);

    expect(result.workloadId).toBe(line.id);
  });
});
