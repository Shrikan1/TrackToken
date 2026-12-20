import { describe, expect, it } from 'vitest';
import { CalculatorCatalog } from '@/features/calculator/catalog';
import { validateWorkload } from '@/features/calculator/validate-workload';
import { emptyWorkload, type WorkloadDraft } from '@/features/calculator/workload-draft';
import { getCatalog } from '@/lib/catalog';

const catalog = CalculatorCatalog.parse(getCatalog());
const workload = {
  ...emptyWorkload(),
  providerId: 'openai',
  modelId: 'gpt-6.2-sol',
  monthlyRequests: '12,000',
  avgInputTokens: '1500',
  avgOutputTokens: '100',
  taskType: 'classification_extraction',
  qualityRequirement: 'good_enough',
  repeatedPrefixPercent: '12.5',
  batchEligiblePercent: '100',
} satisfies WorkloadDraft;

describe('manual workload validation', () => {
  it('projects the public catalog to model metadata without price amounts', () => {
    expect(catalog.models.length).toBe(getCatalog().models.length);
    expect(catalog.models[0]).toHaveProperty('priceBands.0.minInputTokens');
    expect(catalog.models[0]).not.toHaveProperty('priceBands.0.standard');
    expect(catalog).not.toHaveProperty('sources');
  });

  it('normalizes counts and percentages into a strict workload line', () => {
    expect(validateWorkload(workload, catalog).line).toEqual({
      id: workload.id, providerId: 'openai', modelId: 'gpt-6.2-sol', monthlyRequests: 12_000,
      avgInputTokens: 1500, avgOutputTokens: 100, taskType: 'classification_extraction',
      qualityRequirement: 'good_enough', repeatedPrefixShare: 0.125, batchEligibleShare: 1,
    });
  });

  it.each(['', '3.2', '1e3', '1,20', '1,000,000,001', '-1'])('rejects invalid counts (%j)', monthlyRequests => {
    const review = validateWorkload({ ...workload, monthlyRequests }, catalog);
    expect(review.errors.monthlyRequests).toBeTruthy();
    expect(review.line).toBeUndefined();
  });

  it('distinguishes explicit zero from an unknown value and enforces token usage', () => {
    const zero = { ...workload, monthlyRequests: '0', avgInputTokens: '0', avgOutputTokens: '0', batchEligiblePercent: '0' };
    expect(validateWorkload(zero, catalog).line).toMatchObject({ monthlyRequests: 0, avgInputTokens: 0, avgOutputTokens: 0 });
    expect(validateWorkload({ ...zero, monthlyRequests: '1' }, catalog).errors.avgInputTokens).toContain('above 0');
    expect(validateWorkload({ ...zero, batchEligiblePercent: '' }, catalog).errors.batchEligiblePercent).toBeTruthy();
    expect(validateWorkload({ ...zero, batchEligiblePercent: '100.00000000000000001' }, catalog).line).toBeUndefined();
  });

  it('flags model mismatches, limits, and missing input bands without changing the draft', () => {
    expect(validateWorkload({ ...workload, providerId: 'anthropic' }, catalog).errors.modelId).toContain('unavailable');
    expect(validateWorkload({ ...workload, avgOutputTokens: '20000' }, catalog).errors.avgOutputTokens).toContain('16,384');
    expect(validateWorkload({ ...workload, avgInputTokens: '200000' }, catalog).errors.avgInputTokens).toContain('context limit');
    const refreshed = { ...catalog, models: [{ ...catalog.models.find(model => model.id === workload.modelId)!,
      priceBands: [{ minInputTokens: 0, maxInputTokens: 1000 }],
    }] };
    expect(validateWorkload(workload, refreshed).errors.avgInputTokens).toContain('no rate');
    expect(workload.avgInputTokens).toBe('1500');
  });
});
