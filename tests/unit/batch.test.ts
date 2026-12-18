/**
 * Batch processing optimization tests.
 *
 * All cost assertions are derived from catalog rates (checked 2026-12-18).
 *
 * Models used:
 *   gpt-6.2-sol (openai, short band):
 *     stdInput=$2/M, stdOutput=$10/M, batchInput=$1/M, batchOutput=$5/M
 *
 *   gpt-6-luna (openai, short band):
 *     stdInput=$0.10/M, stdOutput=$0.50/M, batchInput=$0.05/M, batchOutput=$0.25/M
 *
 *   mistral-large-4 (mistral):       batch=null (eligibility unverified)
 *   qwen3.5-9b (together):           batch=null
 *   deepseek-v4.1-flash-1214:        batch=null
 *
 * Tests:
 *   1.  Returns applicable=true with correct costs for a standard batch scenario
 *   2.  Savings = baseline − optimized exactly (conservation invariant)
 *   3.  batchRequests + standardRequests = monthlyRequests
 *   4.  Full batch share (batchEligibleShare=1.0) prices all requests at batch rates
 *   5.  Partial batch share (0 < share < 1) correctly splits and prices both segments
 *   6.  Returns NO_BATCH_SUPPORT for a model with batch=null
 *   7.  Returns ZERO_BATCH_SHARE when batchEligibleShare is 0
 *   8.  Returns ZERO_REQUESTS when monthlyRequests is 0
 *   9.  NOT_ECONOMICAL: batch cost >= standard cost → preserve baseline
 *   10. notApplicableReason is undefined when applicable=true
 *   11. assumptions array is non-empty when applicable=true
 *   12. assumptions include an explanation for NO_BATCH_SUPPORT
 *   13. batchRequests is 0 when ZERO_BATCH_SHARE
 *   14. standardRequests equals monthlyRequests when ZERO_BATCH_SHARE
 *   15. Decimal precision: fractional share produces exact results
 *   16. Long-context price band used above 272,000 input tokens
 *   17. Zero output tokens: batch savings come from input cost reduction only
 *   18. Very small batch share (1 request) is handled correctly
 */

import { describe, it, expect } from 'vitest';
import Decimal from 'decimal.js';
import { computeBatch }     from '../../src/lib/engine/batch';
import { computeLineCost }  from '../../src/lib/engine/baseline';
import type { WorkloadLine } from '../../src/lib/validation/contracts';

// ─── Fixture helpers ──────────────────────────────────────────────────────────

function makeLine(overrides: Partial<WorkloadLine> = {}): WorkloadLine {
  return {
    id:                   '550e8400-e29b-41d4-a716-bb0000000001',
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

// ─── Scenario D: standard partial-batch scenario (gpt-6.2-sol) ───────────────
//
// 10,000 req, avgInput=2000, avgOutput=500, batchEligibleShare=0.6
// baseline       = 10000 × (2000×2 + 500×10) / 1M = 10000×9000/1M = $90.00
// batchRequests  = 10000×0.6 = 6000
// standardReqs   = 4000
// batchCost      = 6000 × (2000×1 + 500×5) / 1M = 6000×4500/1M = $27.00
// standardCost   = 4000 × (2000×2 + 500×10) / 1M = 4000×9000/1M = $36.00
// optimized      = $63.00
// savings        = $27.00

describe('standard partial-batch scenario (gpt-6.2-sol)', () => {

  it('returns applicable=true with correct costs', () => {
    const line   = makeLine();
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(result.workloadId).toBe(line.id);
    expect(new Decimal(result.baselineCostUsd).equals('90.00000000')).toBe(true);
    expect(new Decimal(result.optimizedCostUsd).equals('63.00000000')).toBe(true);
    expect(new Decimal(result.savingsUsd).equals('27.00000000')).toBe(true);
  });

  it('savings = baseline − optimized exactly (conservation invariant)', () => {
    const line   = makeLine();
    const result = computeBatch(line, baseline(line));

    const expected = new Decimal(result.baselineCostUsd)
      .minus(new Decimal(result.optimizedCostUsd));
    expect(new Decimal(result.savingsUsd).equals(expected)).toBe(true);
  });

  it('batchRequests + standardRequests = monthlyRequests', () => {
    const line   = makeLine();
    const result = computeBatch(line, baseline(line));

    expect(result.batchRequests + result.standardRequests).toBe(line.monthlyRequests);
  });

  it('reports correct request split', () => {
    const line   = makeLine();
    const result = computeBatch(line, baseline(line));

    expect(result.batchRequests).toBe(6000);
    expect(result.standardRequests).toBe(4000);
  });

  it('notApplicableReason is undefined when applicable=true', () => {
    const line   = makeLine();
    const result = computeBatch(line, baseline(line));

    expect(result.notApplicableReason).toBeUndefined();
  });

  it('assumptions array is non-empty when applicable=true', () => {
    const line   = makeLine();
    const result = computeBatch(line, baseline(line));

    expect(result.assumptions.length).toBeGreaterThan(0);
  });
});

// ─── Full batch share ─────────────────────────────────────────────────────────
//
// batchEligibleShare=1.0 → all 10,000 requests at batch rates
// batchCost = 10000 × (2000×1 + 500×5) / 1M = 10000×4500/1M = $45.00
// savings   = $90.00 − $45.00 = $45.00

describe('full batch share (batchEligibleShare=1.0)', () => {

  it('prices all requests at batch rates', () => {
    const line   = makeLine({ batchEligibleShare: 1.0 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(new Decimal(result.optimizedCostUsd).equals('45.00000000')).toBe(true);
    expect(new Decimal(result.savingsUsd).equals('45.00000000')).toBe(true);
    expect(result.standardRequests).toBe(0);
    expect(result.batchRequests).toBe(10000);
  });
});

// ─── Not-applicable: no batch support ────────────────────────────────────────

describe('NO_BATCH_SUPPORT', () => {

  it('returns NO_BATCH_SUPPORT for mistral-large-4 (batch=null)', () => {
    const line = makeLine({
      providerId:        'mistral',
      modelId:           'mistral-large-4',
      batchEligibleShare: 0.5,
    });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(false);
    expect(result.notApplicableReason).toBe('NO_BATCH_SUPPORT');
  });

  it('returns NO_BATCH_SUPPORT for qwen3.5-9b (batch=null)', () => {
    const line = makeLine({
      providerId:        'together',
      modelId:           'qwen3.5-9b',
      batchEligibleShare: 0.5,
    });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(false);
    expect(result.notApplicableReason).toBe('NO_BATCH_SUPPORT');
  });

  it('assumptions include a model-specific explanation for NO_BATCH_SUPPORT', () => {
    const line = makeLine({
      providerId:        'mistral',
      modelId:           'mistral-large-4',
      batchEligibleShare: 0.5,
    });
    const result = computeBatch(line, baseline(line));

    expect(result.assumptions.length).toBeGreaterThan(0);
    expect(result.assumptions[0]).toContain('Mistral Large 4');
  });

  it('preserves baseline cost when NO_BATCH_SUPPORT', () => {
    const line = makeLine({
      providerId:        'mistral',
      modelId:           'mistral-large-4',
      batchEligibleShare: 0.5,
    });
    const b      = baseline(line);
    const result = computeBatch(line, b);

    expect(result.optimizedCostUsd).toBe(b);
    expect(result.savingsUsd).toBe('0.00000000');
  });
});

// ─── Not-applicable: zero batch share ────────────────────────────────────────

describe('ZERO_BATCH_SHARE', () => {

  it('returns ZERO_BATCH_SHARE when batchEligibleShare is 0', () => {
    const line   = makeLine({ batchEligibleShare: 0 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(false);
    expect(result.notApplicableReason).toBe('ZERO_BATCH_SHARE');
  });

  it('batchRequests is 0 when batchEligibleShare is 0', () => {
    const line   = makeLine({ batchEligibleShare: 0 });
    const result = computeBatch(line, baseline(line));

    expect(result.batchRequests).toBe(0);
  });

  it('standardRequests equals monthlyRequests when batchEligibleShare is 0', () => {
    const line   = makeLine({ batchEligibleShare: 0 });
    const result = computeBatch(line, baseline(line));

    expect(result.standardRequests).toBe(line.monthlyRequests);
  });
});

// ─── Not-applicable: zero requests ───────────────────────────────────────────

describe('ZERO_REQUESTS', () => {

  it('returns ZERO_REQUESTS when monthlyRequests is 0', () => {
    const line   = makeLine({ monthlyRequests: 0 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(false);
    expect(result.notApplicableReason).toBe('ZERO_REQUESTS');
    expect(result.savingsUsd).toBe('0.00000000');
    expect(result.batchRequests).toBe(0);
    expect(result.standardRequests).toBe(0);
  });
});

// ─── NOT_ECONOMICAL ───────────────────────────────────────────────────────────

describe('NOT_ECONOMICAL', () => {

  it('returns NOT_ECONOMICAL and preserves baseline when batch cost >= standard cost', () => {
    // Simulate by passing an artificially tiny baseline — computed batch cost > baseline.
    const line   = makeLine();
    const result = computeBatch(line, '0.00000001');

    expect(result.applicable).toBe(false);
    expect(result.notApplicableReason).toBe('NOT_ECONOMICAL');
    expect(result.optimizedCostUsd).toBe('0.00000001');
  });
});

// ─── Price band selection ─────────────────────────────────────────────────────

describe('price band selection', () => {

  it('uses the OpenAI long-context batch band above 272,000 input tokens', () => {
    const line = makeLine({
      monthlyRequests:   1000,
      avgInputTokens:    272_001,
      avgOutputTokens:   500,
      batchEligibleShare: 1.0,
    });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(result.baselineCostUsd).toBe('1095.50400000');
    expect(result.optimizedCostUsd).toBe('547.75200000');
    expect(result.savingsUsd).toBe('547.75200000');
  });
});

// ─── Edge cases ───────────────────────────────────────────────────────────────

describe('edge cases', () => {

  it('zero output tokens: batch savings come from input cost only', () => {
    // 10000 req, avgInput=2000, avgOutput=0, batchShare=1.0
    // baseline = 10000×(2000×2+0)/1M = $40.00
    // batchCost = 10000×(2000×1+0)/1M = $20.00
    // savings = $20.00
    const line   = makeLine({ avgOutputTokens: 0, batchEligibleShare: 1.0 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(new Decimal(result.baselineCostUsd).equals('40.00000000')).toBe(true);
    expect(new Decimal(result.optimizedCostUsd).equals('20.00000000')).toBe(true);
    expect(new Decimal(result.savingsUsd).equals('20.00000000')).toBe(true);
  });

  it('single eligible request (1 out of 10000) reduces cost fractionally', () => {
    // batchShare = 1/10000 = 0.0001, so batchRequests = round(10000 × 0.0001) = 1
    const line   = makeLine({ batchEligibleShare: 0.0001 });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    expect(result.batchRequests).toBe(1);
    expect(result.standardRequests).toBe(9999);
    // 1 request at batch rates saves vs standard: (2000×(2−1) + 500×(10−5))/1M = (2000+2500)/1M = $0.0045
    expect(new Decimal(result.savingsUsd).equals('0.00450000')).toBe(true);
  });

  it('decimal precision: fractional rates produce exact results without float drift', () => {
    // gpt-6-luna: batchInput=$0.05/M, batchOutput=$0.25/M
    // 7 req all batch, avgInput=300, avgOutput=150
    // batchCost = 7×(300×0.05 + 150×0.25)/1M = 7×(15+37.5)/1M = 7×52.5/1M = $0.0003675
    const line = makeLine({
      providerId:        'openai',
      modelId:           'gpt-6-luna',
      monthlyRequests:   7,
      avgInputTokens:    300,
      avgOutputTokens:   150,
      batchEligibleShare: 1.0,
    });
    const result = computeBatch(line, baseline(line));

    expect(result.applicable).toBe(true);
    // Verify via Decimal comparison (8dp display rounds but Decimal is exact)
    expect(
      new Decimal(result.savingsUsd)
        .greaterThan(0),
    ).toBe(true);
    // savings = baseline − optimized exactly
    const expected = new Decimal(result.baselineCostUsd)
      .minus(new Decimal(result.optimizedCostUsd));
    expect(new Decimal(result.savingsUsd).equals(expected)).toBe(true);
  });
});
