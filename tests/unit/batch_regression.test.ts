/**
 * Batch engine regression tests.
 *
 * These tests cover the issues identified in the Milestone 3 review:
 *
 *   R-B-1.  Decimal shares round down to whole eligible batch requests.
 *   R-B-2.  Conservation invariant: batchRequests + standardRequests = monthlyRequests
 *           for all rounding scenarios
 *   R-B-3.  An exact decimal boundary is a whole batch request.
 *   R-B-4.  Rounding at exactly 0.5 share: 3 requests → 1 batch (floor), not 2 (round)
 *   R-B-5.  Zero standard requests when batchEligibleShare=1.0 (edge case)
 *   R-B-6.  Output token cost independence: switching batchShare does not change output cost
 *           for the standard segment; only batch segment output uses batch output rate
 *   R-B-7.  Savings conservation: savings = baseline − optimized exactly for all splits
 *
 * All cost assertions are derived from catalog rates (checked 2026-12-18).
 */

import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { computeBatch }     from '../../src/lib/engine/batch';
import { computeLineCost }  from '../../src/lib/engine/baseline';
import type { WorkloadLine } from '../../src/lib/validation/contracts';

// ─── Fixture helpers ──────────────────────────────────────────────────────────

function makeLine(overrides: Partial<WorkloadLine> = {}): WorkloadLine {
  return {
    id:                   '550e8400-e29b-41d4-a716-bb0000000099',
    providerId:           'openai',
    modelId:              'gpt-6.2-sol',
    monthlyRequests:      10000,
    avgInputTokens:       2000,
    avgOutputTokens:      500,
    taskType:             'chat',
    qualityRequirement:   'good_enough',
    repeatedPrefixShare:  0,
    batchEligibleShare:   0.6,
    ...overrides,
  };
}

function baseline(line: WorkloadLine): string {
  const r = computeLineCost(line);
  if (!r.ok) throw new Error(`Baseline failed: ${r.error.message}`);
  return r.value.totalCostUsd;
}

// ─── R-B-1/R-B-4: Math.floor rounding (conservative) ────────────────────────

describe('batch request split rounds decimal shares down', () => {

  it('monthlyRequests=3, share=0.5 → batchRequests=1 (floor), not 2 (round)', () => {
    // Math.floor(3 × 0.5) = Math.floor(1.5) = 1
    // Math.round(3 × 0.5) = Math.round(1.5) = 2 (incorrect — over-counts batch)
    const line   = makeLine({ monthlyRequests: 3, batchEligibleShare: 0.5 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(result.batchRequests).toBe(1);
    expect(result.standardRequests).toBe(2);
  });

  it('monthlyRequests=7, share=0.3 → batchRequests=2 (floor of 2.1)', () => {
    // Math.floor(7 × 0.3) = Math.floor(2.1) = 2
    const line   = makeLine({ monthlyRequests: 7, batchEligibleShare: 0.3 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(result.batchRequests).toBe(2);
    expect(result.standardRequests).toBe(5);
  });

  it('monthlyRequests=10, share=0.333 → batchRequests=3 (floor of 3.33)', () => {
    const line   = makeLine({ monthlyRequests: 10, batchEligibleShare: 0.333 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(result.batchRequests).toBe(3);
    expect(result.standardRequests).toBe(7);
  });

  it('allocates exactly 29 batch requests at a 29% share of 100', () => {
    const line = makeLine({ monthlyRequests: 100, batchEligibleShare: 0.29 });
    expect(computeBatch(line, '0.90000000')).toMatchObject({
      batchRequests: 29,
      standardRequests: 71,
      optimizedCostUsd: '0.76950000',
      savingsUsd: '0.13050000',
    });
  });

  it('keeps a request in the standard segment below one batch request', () => {
    const line = makeLine({ monthlyRequests: 1, batchEligibleShare: 0.99 });
    const baselineCostUsd = baseline(line);
    expect(computeBatch(line, baselineCostUsd)).toMatchObject({
      applicable: false,
      notApplicableReason: 'NO_WHOLE_BATCH_REQUESTS',
      batchRequests: 0,
      standardRequests: 1,
      optimizedCostUsd: baselineCostUsd,
    });
  });
});

// ─── R-B-2: Conservation invariant for all rounding scenarios ────────────────

describe('R-B-2: batchRequests + standardRequests = monthlyRequests (all scenarios)', () => {

  const cases: Array<{ total: number; share: number }> = [
    { total: 1,     share: 0.5   },
    { total: 3,     share: 0.5   },
    { total: 7,     share: 0.3   },
    { total: 100,   share: 0.333 },
    { total: 10000, share: 0.6   },
    { total: 10000, share: 1.0   },
    { total: 10000, share: 0.001 },
  ];

  for (const { total, share } of cases) {
    it(`total=${total}, share=${share} → split sums to total`, () => {
      const line   = makeLine({ monthlyRequests: total, batchEligibleShare: share });
      const result = computeBatch(line, baseline(line));

      expect(result.batchRequests + result.standardRequests).toBe(total);
    });
  }
});

// ─── R-B-5: Zero standard requests ───────────────────────────────────────────

describe('R-B-5: zero standard requests when batchEligibleShare=1.0', () => {

  it('standardRequests is 0 when batchEligibleShare=1.0', () => {
    const line   = makeLine({ batchEligibleShare: 1.0 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(result.standardRequests).toBe(0);
    expect(result.batchRequests).toBe(line.monthlyRequests);
  });

  it('optimizedCostUsd with share=1.0 equals cost of all requests at batch rates', () => {
    // 10000 req, avgInput=2000, avgOutput=500, all batch
    // batchCost = 10000×(2000×1+500×5)/1M = 10000×4500/1M = $45.00
    const line   = makeLine({ batchEligibleShare: 1.0 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(new Decimal(result.optimizedCostUsd).equals('45.00000000')).toBe(true);
  });
});

// ─── R-B-6: Output token cost uses batch output rate for batch segment ────────

describe('R-B-6: batch output rate applied to batch segment, standard rate to remainder', () => {

  it('output cost with share=1.0 uses batch output rate throughout', () => {
    // gpt-6.2-sol: stdOutput=$10/M, batchOutput=$5/M
    // 10000 req all batch, avgOutput=500:
    //   batchOutputCost = 10000×500×5/1M = $25.00
    //   standardOutputCost = 0
    // With share=0 (all standard): stdOutputCost = 10000×500×10/1M = $50.00
    const allBatch    = makeLine({ batchEligibleShare: 1.0, avgInputTokens: 0 });
    const allStandard = makeLine({ batchEligibleShare: 0,   avgInputTokens: 0 });

    const batchResult    = computeBatch(allBatch,    baseline(allBatch));
    // allStandard has share=0 → ZERO_BATCH_SHARE, but we can still check the
    // optimized cost equals the standard output cost (which is the baseline).
    const standardResult = computeBatch(allStandard, baseline(allStandard));

    // All-batch output cost: 10000×500×5/1M = $25.00
    expect(batchResult.applicable).toBe(true);
    expect(new Decimal(batchResult.optimizedCostUsd).equals('25.00000000')).toBe(true);

    // All-standard (not applicable): cost = baseline = $50.00
    expect(standardResult.applicable).toBe(false);
    expect(new Decimal(standardResult.optimizedCostUsd).equals('50.00000000')).toBe(true);
  });

  it('mixed split: output cost is weighted sum of batch and standard output rates', () => {
    // 10000 req, share=0.6, avgInput=0, avgOutput=500
    // batchOutputCost    = 6000×500×5/1M  = $15.00
    // standardOutputCost = 4000×500×10/1M = $20.00
    // optimized = $35.00
    // baseline  = 10000×500×10/1M = $50.00
    // savings   = $15.00
    const line   = makeLine({ batchEligibleShare: 0.6, avgInputTokens: 0 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(new Decimal(result.baselineCostUsd).equals('50.00000000')).toBe(true);
    expect(new Decimal(result.optimizedCostUsd).equals('35.00000000')).toBe(true);
    expect(new Decimal(result.savingsUsd).equals('15.00000000')).toBe(true);
  });
});

// ─── R-B-7: Savings conservation ─────────────────────────────────────────────

describe('R-B-7: savings = baseline − optimized exactly', () => {

  const shares = [0.1, 0.25, 0.5, 0.6, 0.9, 1.0];

  for (const share of shares) {
    it(`savings conservation at batchEligibleShare=${share}`, () => {
      const line   = makeLine({ batchEligibleShare: share });
      const result = computeBatch(line, baseline(line));

      if (!result.applicable) return; // skip NOT_ECONOMICAL edge cases

      const expected = new Decimal(result.baselineCostUsd)
        .minus(new Decimal(result.optimizedCostUsd));
      expect(new Decimal(result.savingsUsd).equals(expected)).toBe(true);
    });
  }
});
