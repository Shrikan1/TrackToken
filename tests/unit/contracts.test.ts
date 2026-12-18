import { describe, expect, it } from 'vitest';
import { IntakeRequest, LLMOutput, WorkloadLine, Workloads } from '../../src/lib/validation/contracts';

const line = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  providerId: 'example', modelId: 'example-model', monthlyRequests: 100,
  avgInputTokens: 10, avgOutputTokens: 5, taskType: 'chat',
  qualityRequirement: 'good_enough', repeatedPrefixShare: 0.5, batchEligibleShare: 0.2,
};
const unknown = { value: null, origin: 'unknown' };
const draft = {
  providerId: unknown, modelId: unknown, monthlyRequests: { value: 100, origin: 'explicit' },
  avgInputTokens: unknown, avgOutputTokens: unknown, taskType: unknown,
  qualityRequirement: unknown, repeatedPrefixShare: unknown, batchEligibleShare: unknown,
};

describe('workload contracts', () => {
  it('accepts a structurally valid workload', () => expect(WorkloadLine.safeParse(line).success).toBe(true));
  it('rejects negative request volume', () => expect(WorkloadLine.safeParse({ ...line, monthlyRequests: -1 }).success).toBe(false));
  it('rejects shares above one', () => expect(WorkloadLine.safeParse({ ...line, repeatedPrefixShare: 1.1 }).success).toBe(false));
  it('rejects duplicate workload ids', () => expect(Workloads.safeParse([line, line]).success).toBe(false));
});

describe('AI output contracts', () => {
  it('accepts an incomplete draft with explicit unknowns', () => expect(LLMOutput.safeParse({ workloads: [draft] }).success).toBe(true));
  it('rejects inferred fields without a reason', () => expect(LLMOutput.safeParse({ workloads: [{ ...draft, avgInputTokens: { value: 10, origin: 'inferred' } }] }).success).toBe(false));
  it('rejects values incorrectly labeled unknown', () => expect(LLMOutput.safeParse({ workloads: [{ ...draft, monthlyRequests: { value: 100, origin: 'unknown' } }] }).success).toBe(false));
  it('rejects oversized intake descriptions', () => expect(IntakeRequest.safeParse({ description: 'x'.repeat(4001) }).success).toBe(false));
});
