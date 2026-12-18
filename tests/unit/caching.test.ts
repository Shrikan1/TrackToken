import { describe, expect, it } from 'vitest';
import { computeCaching, computeLineCost } from '../../src/lib/engine';
import type { WorkloadLine } from '../../src/lib/validation/contracts';

function makeLine(overrides: Partial<WorkloadLine> = {}): WorkloadLine {
  return {
    id: '550e8400-e29b-41d4-a716-cc0000000001',
    providerId: 'openai',
    modelId: 'gpt-6.2-sol',
    monthlyRequests: 10_000,
    avgInputTokens: 4_000,
    avgOutputTokens: 500,
    taskType: 'chat',
    qualityRequirement: 'good_enough',
    repeatedPrefixShare: 0.5,
    batchEligibleShare: 0,
    ...overrides,
  };
}

function estimate(line: WorkloadLine) {
  const baseline = computeLineCost(line);
  if (!baseline.ok) throw new Error(baseline.error.message);
  return computeCaching(line, baseline.value.totalCostUsd);
}

describe('prompt caching', () => {
  it('charges the inclusive write price for misses and retains standard output pricing', () => {
    expect(estimate(makeLine())).toMatchObject({
      applicable: true,
      baselineCostUsd: '130.00000000',
      optimizedCostUsd: '101.60000000',
      savingsUsd: '28.40000000',
      breakdown: {
        readCostUsd: '1.60000000',
        writeCostUsd: '10.00000000',
        missCostUsd: '0.00000000',
        uncachedCostUsd: '40.00000000',
        outputCostUsd: '50.00000000',
      },
    });
  });

  it('charges standard rates for misses on Gemini Neon', () => {
    const result = estimate(makeLine({
      providerId: 'google',
      modelId: 'gemini-4-neon',
      monthlyRequests: 5_000,
      avgInputTokens: 50_000,
      avgOutputTokens: 1_000,
      repeatedPrefixShare: 0.8,
    }));
    expect(result).toMatchObject({
      applicable: true,
      baselineCostUsd: '825.00000000',
      optimizedCostUsd: '369.00000000',
      savingsUsd: '456.00000000',
      breakdown: { writeCostUsd: '0.00000000', missCostUsd: '120.00000000' },
    });
  });

  it.each([
    ['openai', 'gpt-6.2-sol', 2_047, '1024'],
    ['google', 'gemini-4-neon', 8_191, '4096'],
    ['anthropic', 'claude-sonnet-5.5', 1_023, '512'],
  ])('enforces the prefix minimum for %s %s', (providerId, modelId, avgInputTokens, minimum) => {
    const result = estimate(makeLine({ providerId, modelId, avgInputTokens }));
    expect(result.notApplicableReason).toBe('PREFIX_TOO_SHORT');
    expect(result.assumptions[0]).toContain(`provider minimum of ${minimum} tokens`);
    expect(result.optimizedCostUsd).toBe(result.baselineCostUsd);
  });

  it.each([
    ['openai', 'gpt-6.2-sol', 2_048],
    ['google', 'gemini-4-neon', 8_192],
    ['google', 'gemini-4-hydrogen', 8_192],
    ['anthropic', 'claude-sonnet-5.5', 1_024],
  ])('accepts an exact prefix minimum for %s %s', (providerId, modelId, avgInputTokens) => {
    expect(estimate(makeLine({ providerId, modelId, avgInputTokens })).applicable).toBe(true);
  });

  it.each([
    { repeatedPrefixShare: 0, reason: 'ZERO_PREFIX_SHARE' },
    { monthlyRequests: 0, reason: 'ZERO_REQUESTS' },
    { providerId: 'google', modelId: 'gemini-3.5-flash-lite', reason: 'NO_CACHE_SUPPORT' },
    { providerId: 'together', modelId: 'qwen3.5-9b', reason: 'NO_CACHE_SUPPORT' },
  ])('preserves baseline for $reason', ({ reason, ...overrides }) => {
    const result = estimate(makeLine(overrides));
    expect(result).toMatchObject({ applicable: false, notApplicableReason: reason, savingsUsd: '0.00000000' });
    expect(result.optimizedCostUsd).toBe(result.baselineCostUsd);
    expect(result.breakdown).toBeUndefined();
  });

  it('preserves a supplied baseline below the estimated cache cost', () => {
    const result = computeCaching(makeLine(), '0.01000000');
    expect(result).toMatchObject({
      applicable: false,
      notApplicableReason: 'NOT_ECONOMICAL',
      optimizedCostUsd: '0.01000000',
    });
  });

  it('applies caching to the full prefix with zero standard non-prefix cost', () => {
    const result = estimate(makeLine({ repeatedPrefixShare: 1 }));
    expect(result).toMatchObject({
      applicable: true,
      optimizedCostUsd: '73.20000000',
      savingsUsd: '56.80000000',
      breakdown: { uncachedCostUsd: '0.00000000' },
    });
  });

  it('keeps fractional rates and supports zero output tokens', () => {
    const result = estimate(makeLine({
      modelId: 'gpt-6-luna',
      monthlyRequests: 1_000,
      avgInputTokens: 2_048,
      avgOutputTokens: 0,
    }));
    expect(result).toMatchObject({
      applicable: true,
      optimizedCostUsd: '0.13619200',
      savingsUsd: '0.06860800',
      breakdown: { readCostUsd: '0.00819200', writeCostUsd: '0.02560000', outputCostUsd: '0.00000000' },
    });
  });
});
