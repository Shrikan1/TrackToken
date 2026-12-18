import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { computeCaching, DEFAULT_HIT_RATE } from '../../src/lib/engine';
import type { WorkloadLine } from '../../src/lib/validation/contracts';

const solLine: WorkloadLine = {
  id: '550e8400-e29b-41d4-a716-cc0000000012',
  providerId: 'openai',
  modelId: 'gpt-6.2-sol',
  monthlyRequests: 10_000,
  avgInputTokens: 4_000,
  avgOutputTokens: 500,
  taskType: 'chat',
  qualityRequirement: 'good_enough',
  repeatedPrefixShare: 0.5,
  batchEligibleShare: 0,
};

// Fixtures use hand-priced baselines and expected charges independent of engine arithmetic.
const solBaseline = '130.00000000';

describe('cache billing regression', () => {
  it('accounts for all 40 million input tokens in the inclusive billing buckets', () => {
    const { breakdown } = computeCaching(solLine, solBaseline);
    expect(breakdown).toBeDefined();
    if (!breakdown) throw new Error('Expected a cache cost breakdown');

    const hitTokens = new Decimal(breakdown.readCostUsd).times(1_000_000).div('0.10');
    const missTokens = new Decimal(breakdown.writeCostUsd).times(1_000_000).div('2.50');
    const nonPrefixTokens = new Decimal(breakdown.uncachedCostUsd).times(1_000_000).div('2');
    expect([hitTokens.toNumber(), missTokens.toNumber(), nonPrefixTokens.toNumber()]).toEqual([
      16_000_000, 4_000_000, 20_000_000,
    ]);
    expect(hitTokens.plus(missTokens).plus(nonPrefixTokens).toNumber()).toBe(40_000_000);
    expect(breakdown.missCostUsd).toBe('0.00000000');
  });

  it('applies the Anthropic write rate once per prefix miss', () => {
    const result = computeCaching({
      ...solLine,
      providerId: 'anthropic',
      modelId: 'claude-fable-5.2',
      monthlyRequests: 1_000,
      avgInputTokens: 10_000,
      avgOutputTokens: 1_000,
      repeatedPrefixShare: 0.6,
    }, '120.00000000');
    expect(result).toMatchObject({
      applicable: true,
      optimizedCostUsd: '84.96000000',
      savingsUsd: '35.04000000',
      breakdown: {
        readCostUsd: '0.96000000',
        writeCostUsd: '12.00000000',
        missCostUsd: '0.00000000',
        uncachedCostUsd: '32.00000000',
        outputCostUsd: '40.00000000',
      },
    });
  });

  it.each([
    ['mistral', 'mistral-large-4', '38.50000000', '28.42000000', '2.80000000'],
    ['deepseek', 'deepseek-v4.1-flash-1214', '18.00000000', '13.29600000', '1.20000000'],
    ['together', 'muse-spark-open-816b-a42b', '71.25000000', '53.65000000', '5.00000000'],
  ])('uses the published implicit rates for %s %s', (providerId, modelId, baseline, optimized, miss) => {
    expect(computeCaching({ ...solLine, providerId, modelId }, baseline)).toMatchObject({
      applicable: true,
      optimizedCostUsd: optimized,
      breakdown: { writeCostUsd: '0.00000000', missCostUsd: miss },
    });
  });

  it.each([
    [272_000, '549.00000000', '355.88000000', '68.00000000'],
    [272_001, '1095.50400000', '709.26258000', '136.00050000'],
  ])('selects the OpenAI price band at %i input tokens', (avgInputTokens, baseline, optimized, write) => {
    expect(computeCaching({ ...solLine, monthlyRequests: 1_000, avgInputTokens }, baseline)).toMatchObject({
      applicable: true,
      optimizedCostUsd: optimized,
      breakdown: { writeCostUsd: write, missCostUsd: '0.00000000' },
    });
  });

  it.each([
    [100_000, '10.00000000', '6.65000000', '1.25000000'],
    [100_001, '50.00050000', '33.25033250', '6.25006250'],
  ])('selects the Claude Haiku price band at %i input tokens', (avgInputTokens, baseline, optimized, write) => {
    const result = computeCaching({
      ...solLine,
      providerId: 'anthropic',
      modelId: 'claude-haiku-5.5',
      monthlyRequests: 1_000,
      avgInputTokens,
      avgOutputTokens: 0,
    }, baseline);
    expect(result).toMatchObject({
      applicable: true,
      optimizedCostUsd: optimized,
      breakdown: { writeCostUsd: write, missCostUsd: '0.00000000' },
    });
  });

  it('uses 80% by default', () => {
    expect(DEFAULT_HIT_RATE.eq('0.80')).toBe(true);
    const result = computeCaching(solLine, solBaseline);
    expect(result).toEqual(computeCaching(solLine, solBaseline, new Decimal('0.80')));
    expect(result.assumptions[0]).toContain('80%');
  });

  it('applies and reports a fractional hit-rate override', () => {
    const result = computeCaching(solLine, solBaseline, new Decimal('0.87654'));
    expect(result.savingsUsd).toBe('32.07392000');
    expect(result.assumptions[0]).toContain('87.654%');
  });

  it('finds savings at a 50% hit rate with inclusive writes', () => {
    expect(computeCaching(solLine, solBaseline, new Decimal('0.50'))).toMatchObject({
      applicable: true,
      optimizedCostUsd: '116.00000000',
      savingsUsd: '14.00000000',
    });
  });

  it('preserves baseline when a low hit rate makes writes uneconomical', () => {
    const result = computeCaching(solLine, solBaseline, new Decimal('0.10'));
    expect(result).toMatchObject({
      applicable: false,
      notApplicableReason: 'NOT_ECONOMICAL',
      optimizedCostUsd: solBaseline,
      savingsUsd: '0.00000000',
    });
    expect(result.assumptions[0]).toContain('10%');
  });

  it.each(['1', '1.5'])('prices every prefix token as a hit for an override of %s', (rate) => {
    expect(computeCaching(solLine, solBaseline, new Decimal(rate))).toMatchObject({
      applicable: true,
      optimizedCostUsd: '92.00000000',
      breakdown: { readCostUsd: '2.00000000', writeCostUsd: '0.00000000', missCostUsd: '0.00000000' },
    });
  });

  it.each(['0', '-0.1'])('keeps baseline with a clamped zero hit rate from %s', (rate) => {
    const result = computeCaching(solLine, solBaseline, new Decimal(rate));
    expect(result.notApplicableReason).toBe('NOT_ECONOMICAL');
    expect(result.assumptions[0]).toContain('0%');
  });

  it.each(['NaN', 'Infinity'])('diagnoses a non-finite hit rate of %s', (rate) => {
    expect(computeCaching(solLine, solBaseline, new Decimal(rate))).toMatchObject({
      notApplicableReason: 'PRICING_FAILED',
      pricingError: { code: 'INVALID_INPUT', workloadId: solLine.id },
    });
  });
});
