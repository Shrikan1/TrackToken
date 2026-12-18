
import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { computeLineCost, computeWorkloadCosts } from '../../src/lib/engine/index';
import type { WorkloadLine } from '../../src/lib/validation/contracts';


function makeLine(overrides: Partial<WorkloadLine> = {}): WorkloadLine {
  return {
    id: '550e8400-e29b-41d4-a716-446655440001',
    providerId: 'openai',
    modelId: 'gpt-6.2-sol',
    monthlyRequests: 1000,
    avgInputTokens: 500,
    avgOutputTokens: 200,
    taskType: 'chat',
    qualityRequirement: 'good_enough',
    repeatedPrefixShare: 0,
    batchEligibleShare: 0,
    ...overrides,
  };
}

const LINE_ID_2 = '550e8400-e29b-41d4-a716-446655440002';


describe('single-line baseline calculation', () => {
  it('calculates input, output and total costs exactly', () => {
    const line = makeLine();
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.inputCostUsd).toBe('1.00000000');
    expect(result.value.outputCostUsd).toBe('2.00000000');
    expect(result.value.totalCostUsd).toBe('3.00000000');
  });

  it('handles zero output tokens — all cost from input', () => {
    const line = makeLine({ avgOutputTokens: 0 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.outputCostUsd).toBe('0.00000000');
    expect(result.value.totalCostUsd).toBe(result.value.inputCostUsd);
  });

  it('handles zero input tokens — all cost from output', () => {
    const line = makeLine({ avgInputTokens: 0, avgOutputTokens: 500 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.inputCostUsd).toBe('0.00000000');
    expect(result.value.totalCostUsd).toBe('5.00000000');
  });

  it('returns zero cost for a zero-request line', () => {
    const line = makeLine({ monthlyRequests: 0 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.inputCostUsd).toBe('0.00000000');
    expect(result.value.outputCostUsd).toBe('0.00000000');
    expect(result.value.totalCostUsd).toBe('0.00000000');
  });
});


describe('decimal precision', () => {
  it('avoids IEEE 754 floating-point drift on fractional rates', () => {
    const line = makeLine({
      providerId: 'openai',
      modelId: 'gpt-6-luna',
      monthlyRequests: 3,
      avgInputTokens: 1,
      avgOutputTokens: 0,
    });
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const actual = new Decimal(result.value.inputCostUsd);
    const expected = new Decimal('0.0000003');
    expect(actual.equals(expected)).toBe(true);
  });

  it('total equals input plus output with no rounding loss', () => {
    const line = makeLine({
      providerId: 'openai',
      modelId: 'gpt-6-luna',
      monthlyRequests: 7,
      avgInputTokens: 300,
      avgOutputTokens: 150,
    });
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const input  = new Decimal(result.value.inputCostUsd);
    const output = new Decimal(result.value.outputCostUsd);
    const total  = new Decimal(result.value.totalCostUsd);

    expect(total.equals(input.plus(output))).toBe(true);
  });
});


describe('price band selection', () => {
  it('uses the long-context band when avgInputTokens >= 128,000', () => {
    const shortLine = makeLine({ avgInputTokens: 127999, avgOutputTokens: 0 });
    const longLine  = makeLine({ avgInputTokens: 128000, avgOutputTokens: 0 });

    const shortResult = computeLineCost(shortLine);
    const longResult  = computeLineCost(longLine);

    expect(shortResult.ok).toBe(true);
    expect(longResult.ok).toBe(true);
    if (!shortResult.ok || !longResult.ok) return;

    expect(new Decimal(shortResult.value.inputCostUsd).equals('255.99800000')).toBe(true);

    expect(new Decimal(longResult.value.inputCostUsd).equals('512.00000000')).toBe(true);
  });

  it('uses correct Haiku 5.5 band for short and long prompts', () => {
    const shortLine = makeLine({
      providerId: 'anthropic',
      modelId: 'claude-haiku-5.5',
      avgInputTokens: 99999,
      avgOutputTokens: 0,
    });
    const longLine = makeLine({
      providerId: 'anthropic',
      modelId: 'claude-haiku-5.5',
      avgInputTokens: 100000,
      avgOutputTokens: 0,
    });

    const shortResult = computeLineCost(shortLine);
    const longResult  = computeLineCost(longLine);

    expect(shortResult.ok).toBe(true);
    expect(longResult.ok).toBe(true);
    if (!shortResult.ok || !longResult.ok) return;

    expect(new Decimal(shortResult.value.inputCostUsd).equals('9.99990000')).toBe(true);

    expect(new Decimal(longResult.value.inputCostUsd).equals('50.00000000')).toBe(true);
  });
});


describe('input validation and error handling', () => {
  it('returns UNKNOWN_MODEL error for a model not in the catalog', () => {
    const line = makeLine({ modelId: 'gpt-99-imaginary' });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('UNKNOWN_MODEL');
    expect(result.error.workloadId).toBe(line.id);
  });

  it('returns UNKNOWN_MODEL when provider does not match the model', () => {
    const line = makeLine({ providerId: 'anthropic', modelId: 'gpt-6.3-astra' });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('UNKNOWN_MODEL');
  });

  it('returns INVALID_INPUT error for negative monthlyRequests', () => {
    const line = makeLine({ monthlyRequests: -1 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_INPUT');
  });

  it('returns INVALID_INPUT error for negative avgInputTokens', () => {
    const line = makeLine({ avgInputTokens: -100 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_INPUT');
  });

  it('returns ZERO_TOKEN_USAGE error when requests > 0 but both token counts are zero', () => {
    const line = makeLine({ monthlyRequests: 100, avgInputTokens: 0, avgOutputTokens: 0 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('ZERO_TOKEN_USAGE');
  });
});


describe('multi-line workload aggregation', () => {
  it('aggregate total equals the exact sum of per-line totals (no double-counting)', () => {
    const lines: WorkloadLine[] = [
      makeLine({ id: '550e8400-e29b-41d4-a716-446655440001' }),
      makeLine({
        id: LINE_ID_2,
        providerId: 'anthropic',
        modelId: 'claude-sonnet-5.5',
        monthlyRequests: 500,
        avgInputTokens: 1000,
        avgOutputTokens: 400,
      }),
    ];

    const result = computeWorkloadCosts(lines);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const sumOfLines = result.value.lines
      .map(l => new Decimal(l.totalCostUsd))
      .reduce((acc, val) => acc.plus(val), new Decimal(0));

    const aggregate = new Decimal(result.value.totalCostUsd);

    expect(aggregate.equals(sumOfLines)).toBe(true);
  });

  it('calculates correctly for multiple valid workload lines', () => {
    const lines: WorkloadLine[] = [
      makeLine({ id: '550e8400-e29b-41d4-a716-446655440001' }),
      makeLine({
        id: LINE_ID_2,
        providerId: 'anthropic',
        modelId: 'claude-sonnet-5.5',
        monthlyRequests: 500,
        avgInputTokens: 1000,
        avgOutputTokens: 400,
      }),
    ];

    const result = computeWorkloadCosts(lines);
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.lines).toHaveLength(2);
    expect(new Decimal(result.value.totalCostUsd).equals('6.00000000')).toBe(true);
  });

  it('fails fast and returns the first line error without processing remaining lines', () => {
    const lines: WorkloadLine[] = [
      makeLine({ id: '550e8400-e29b-41d4-a716-446655440001', modelId: 'nonexistent' }),
      makeLine({ id: LINE_ID_2 }),
    ];

    const result = computeWorkloadCosts(lines);
    expect(result.ok).toBe(false);
    if (result.ok) return;

    expect(result.error.code).toBe('UNKNOWN_MODEL');
    expect(result.error.workloadId).toBe('550e8400-e29b-41d4-a716-446655440001');
  });
});
