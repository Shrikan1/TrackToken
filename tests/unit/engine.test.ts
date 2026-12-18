/**
 * Cost engine tests — baseline calculation accuracy, precision and error handling.
 *
 * SRS NFR-05 requires at least 5 cost-engine tests, one proving no double-counting.
 * This file covers:
 *   1.  Single-line exact calculation (known inputs → verified output)
 *   2.  Input-only cost (zero output tokens)
 *   3.  Output-only cost (zero input tokens)
 *   4.  Zero-request line costs exactly zero
 *   5.  Multi-line aggregate sum conservation (no double-counting)
 *   6.  Decimal precision — no floating-point drift
 *   7.  Price band selection — long-context band activates at threshold
 *   8.  Multi-band model uses correct band for each line
 *   9.  Unknown model returns a typed UNKNOWN_MODEL error
 *   10. Provider mismatch returns UNKNOWN_MODEL (not a cross-provider fallback)
 *   11. Negative requests return INVALID_INPUT error
 *   12. Negative input tokens return INVALID_INPUT error
 *   13. Non-zero requests with zero tokens return ZERO_TOKEN_USAGE error
 *   14. computeWorkloadCosts fails fast on the first bad line
 *   15. computeWorkloadCosts aggregates multiple valid lines correctly
 */

import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { computeLineCost, computeWorkloadCosts } from '../../src/lib/engine/index';
import type { WorkloadLine } from '../../src/lib/validation/contracts';

// ─── Test fixture helpers ─────────────────────────────────────────────────────

/** Returns a fully valid WorkloadLine with optional overrides. */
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

/** Second distinct UUID for multi-line tests. */
const LINE_ID_2 = '550e8400-e29b-41d4-a716-446655440002';

// ─── Single-line calculation accuracy ────────────────────────────────────────

describe('single-line baseline calculation', () => {
  /**
   * Test 1 — Exact calculation for gpt-6.2-sol (short-context band):
   *   input rate  = $2 / million,  output rate = $10 / million
   *   requests    = 1,000
   *   input cost  = 1000 × 500  × 2  / 1,000,000 = $1.00
   *   output cost = 1000 × 200  × 10 / 1,000,000 = $2.00
   *   total       = $3.00
   */
  it('calculates input, output and total costs exactly', () => {
    const line = makeLine();
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.inputCostUsd).toBe('1.00000000');
    expect(result.value.outputCostUsd).toBe('2.00000000');
    expect(result.value.totalCostUsd).toBe('3.00000000');
  });

  /** Test 2 — Input-only: zero output tokens, all cost from input. */
  it('handles zero output tokens — all cost from input', () => {
    const line = makeLine({ avgOutputTokens: 0 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.outputCostUsd).toBe('0.00000000');
    expect(result.value.totalCostUsd).toBe(result.value.inputCostUsd);
  });

  /** Test 3 — Output-only: zero input tokens. */
  it('handles zero input tokens — all cost from output', () => {
    // monthlyRequests > 0 with avgInputTokens = 0 is valid if avgOutputTokens > 0
    const line = makeLine({ avgInputTokens: 0, avgOutputTokens: 500 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.value.inputCostUsd).toBe('0.00000000');
    // 1000 × 500 × 10 / 1_000_000 = $5.00
    expect(result.value.totalCostUsd).toBe('5.00000000');
  });

  /** Test 4 — Zero requests always produce zero cost. */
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

// ─── Decimal precision ────────────────────────────────────────────────────────

describe('decimal precision', () => {
  /**
   * Test 6 — Verify no floating-point drift.
   * gpt-6-luna: input = $0.10/M, output = $0.50/M
   * 3 requests × 1 token × $0.10 / 1M = $0.0000003
   * This cannot be represented exactly in IEEE 754; Decimal.js must handle it.
   */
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

    // $0.10 / 1M × 3 requests × 1 token = exactly $0.0000003
    // Verify via Decimal comparison, not string equality (display rounds to 8dp)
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

    // total must equal input + output exactly, with no rounding discrepancy
    expect(total.equals(input.plus(output))).toBe(true);
  });
});

// ─── Price band selection ─────────────────────────────────────────────────────

describe('price band selection', () => {
  /**
   * Test 7 — Long-context band for GPT-6.2 Sol activates at 128,000 tokens.
   *   Short-context: input = $2/M,  output = $10/M
   *   Long-context:  input = $4/M,  output = $15/M
   */
  it('uses the long-context band when avgInputTokens >= 128,000', () => {
    const shortLine = makeLine({ avgInputTokens: 127999, avgOutputTokens: 0 });
    const longLine  = makeLine({ avgInputTokens: 128000, avgOutputTokens: 0 });

    const shortResult = computeLineCost(shortLine);
    const longResult  = computeLineCost(longLine);

    expect(shortResult.ok).toBe(true);
    expect(longResult.ok).toBe(true);
    if (!shortResult.ok || !longResult.ok) return;

    // Short band rate $2/M: 1000 × 127999 × 2 / 1M = 255.998
    expect(new Decimal(shortResult.value.inputCostUsd).equals('255.99800000')).toBe(true);

    // Long band rate $4/M: 1000 × 128000 × 4 / 1M = 512.000
    expect(new Decimal(longResult.value.inputCostUsd).equals('512.00000000')).toBe(true);
  });

  /** Test 8 — Haiku 5.5 short band vs long band (threshold at 100,000). */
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

    // Short rate $0.10/M: 1000 × 99999 × 0.10 / 1M = 9.9999
    expect(new Decimal(shortResult.value.inputCostUsd).equals('9.99990000')).toBe(true);

    // Long rate $0.50/M: 1000 × 100000 × 0.50 / 1M = 50.00
    expect(new Decimal(longResult.value.inputCostUsd).equals('50.00000000')).toBe(true);
  });
});

// ─── Error handling ───────────────────────────────────────────────────────────

describe('input validation and error handling', () => {
  /** Test 9 — Unknown model returns a typed error, never throws. */
  it('returns UNKNOWN_MODEL error for a model not in the catalog', () => {
    const line = makeLine({ modelId: 'gpt-99-imaginary' });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('UNKNOWN_MODEL');
    expect(result.error.workloadId).toBe(line.id);
  });

  /** Test 10 — Provider mismatch is not a cross-provider fallback. */
  it('returns UNKNOWN_MODEL when provider does not match the model', () => {
    // 'gpt-6.3-astra' belongs to 'openai', not 'anthropic'
    const line = makeLine({ providerId: 'anthropic', modelId: 'gpt-6.3-astra' });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('UNKNOWN_MODEL');
  });

  /** Test 11 — Negative requests are rejected. */
  it('returns INVALID_INPUT error for negative monthlyRequests', () => {
    const line = makeLine({ monthlyRequests: -1 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_INPUT');
  });

  /** Test 12 — Negative input tokens are rejected. */
  it('returns INVALID_INPUT error for negative avgInputTokens', () => {
    const line = makeLine({ avgInputTokens: -100 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('INVALID_INPUT');
  });

  /** Test 13 — Non-zero requests + zero tokens is semantically invalid. */
  it('returns ZERO_TOKEN_USAGE error when requests > 0 but both token counts are zero', () => {
    const line = makeLine({ monthlyRequests: 100, avgInputTokens: 0, avgOutputTokens: 0 });
    const result = computeLineCost(line);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe('ZERO_TOKEN_USAGE');
  });
});

// ─── Multi-line aggregation ───────────────────────────────────────────────────

describe('multi-line workload aggregation', () => {
  /**
   * Test 5 — Conservation invariant: sum of line totals = aggregate total.
   * This directly proves no double-counting.
   */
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

  /** Test 15 — Multiple valid lines produce the correct aggregate. */
  it('calculates correctly for multiple valid workload lines', () => {
    // Line 1: gpt-6.2-sol, 1000 req, 500 in, 200 out → $1 + $2 = $3
    // Line 2: claude-sonnet-5.5, 500 req, 1000 in, 400 out
    //         input:  500 × 1000 × 2 / 1M  = $1.00
    //         output: 500 × 400  × 10 / 1M = $2.00  → $3.00
    // Total: $6.00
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

  /** Test 14 — Fail fast: a single bad line stops the whole computation. */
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
