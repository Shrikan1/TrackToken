
import { describe, it, expect } from 'vitest';
import { filterEligibleCandidates } from '../../src/lib/engine/eligibility';
import type { WorkloadLine }         from '../../src/lib/validation/contracts';


function makeLine(overrides: Partial<WorkloadLine> = {}): WorkloadLine {
  return {
    id:                   '550e8400-e29b-41d4-a716-446655440010',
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


describe('quality requirement filtering', () => {

  it('cheapest_that_works returns all tiers with verified chat quality', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ qualityRequirement: 'cheapest_that_works' }),
    );
    const tiers = new Set(candidates.map(c => c.qualityEntry.tier));
    expect(tiers.has('frontier')).toBe(true);
    expect(tiers.has('mid')).toBe(true);
    expect(tiers.has('small')).toBe(true);
  });

  it('must_stay_frontier excludes mid-tier candidates', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ qualityRequirement: 'must_stay_frontier' }),
    );
    const hasNonFrontier = candidates.some(c => c.qualityEntry.tier !== 'frontier');
    expect(hasNonFrontier).toBe(false);
  });

  it('must_stay_frontier excludes small-tier candidates', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ qualityRequirement: 'must_stay_frontier' }),
    );
    const hasSmalltier = candidates.some(c => c.qualityEntry.tier === 'small');
    expect(hasSmalltier).toBe(false);
  });

  it('good_enough excludes small-tier candidates', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ qualityRequirement: 'good_enough' }),
    );
    const hasSmall = candidates.some(c => c.qualityEntry.tier === 'small');
    expect(hasSmall).toBe(false);
  });

  it('good_enough allows frontier-tier candidates', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ qualityRequirement: 'good_enough' }),
    );
    const hasFrontier = candidates.some(c => c.qualityEntry.tier === 'frontier');
    expect(hasFrontier).toBe(true);
  });
});


describe('optimization support gate', () => {

  it('excludes baseline_only models (mistral-5-flash, deepseek-v4-pro-0813)', () => {
    const candidates = filterEligibleCandidates(makeLine());
    const baselineOnlyIds = ['mistral-5-flash', 'deepseek-v4-pro-0813'];
    for (const id of baselineOnlyIds) {
      const found = candidates.some(c => c.model.id === id);
      expect(found, `baseline_only model "${id}" must not appear as a candidate`).toBe(false);
    }
  });
});


describe('task quality evidence gate', () => {

  it('excludes models with no quality entry for the requested task type', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ taskType: 'rag_qa', qualityRequirement: 'cheapest_that_works' }),
    );
    const found = candidates.some(c => c.model.id === 'gemini-4-hydrogen');
    expect(found).toBe(false);
  });

  it('excludes models with quality only for a different task type', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ taskType: 'summarization', qualityRequirement: 'cheapest_that_works' }),
    );
    const found = candidates.some(c => c.model.id === 'mistral-large-4');
    expect(found).toBe(false);
  });

  it('each returned candidate carries the matched quality entry for the requested task', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ taskType: 'chat', qualityRequirement: 'cheapest_that_works' }),
    );
    for (const c of candidates) {
      expect(c.qualityEntry.taskType).toBe('chat');
      expect(c.qualityEntry.sourceIds.length).toBeGreaterThan(0);
      expect(c.qualityEntry.note).toBeTruthy();
    }
  });
});


describe('current model exclusion', () => {

  it('excludes the current model from candidates (same provider + model ID)', () => {
    const candidates = filterEligibleCandidates(makeLine());
    const selfFound = candidates.some(
      c => c.model.id === 'gpt-6.3-astra' && c.model.providerId === 'openai',
    );
    expect(selfFound).toBe(false);
  });

  it('allows a cross-provider model with the same display characteristics', () => {
    const candidates = filterEligibleCandidates(
      makeLine({
        providerId: 'anthropic',
        modelId:    'claude-fable-5.2',
        qualityRequirement: 'must_stay_frontier',
      }),
    );
    const crossProviderFound = candidates.some(
      c => c.model.id === 'gpt-6.3-astra' && c.model.providerId === 'openai',
    );
    expect(crossProviderFound).toBe(true);
  });
});


describe('capability checks', () => {

  it('excludes models whose maxContextTokens is strictly less than input + output tokens', () => {
    const candidates = filterEligibleCandidates(
      makeLine({
        taskType:           'chat',
        qualityRequirement: 'cheapest_that_works',
        avgInputTokens:     131073,
        avgOutputTokens:    100,
      }),
    );
    const mistralFound = candidates.some(c => c.model.id === 'mistral-large-4');
    expect(mistralFound).toBe(false);
  });

  it('excludes models whose maxOutputTokens is strictly less than avgOutputTokens', () => {
    const candidates = filterEligibleCandidates(
      makeLine({
        taskType:           'chat',
        qualityRequirement: 'cheapest_that_works',
        avgInputTokens:     1000,
        avgOutputTokens:    8193,
      }),
    );
    const flashLiteFound = candidates.some(c => c.model.id === 'gemini-3.5-flash-lite');
    expect(flashLiteFound).toBe(false);
  });

  it('includes a model at the exact context window boundary', () => {
    const candidates = filterEligibleCandidates(
      makeLine({
        taskType:           'chat',
        qualityRequirement: 'cheapest_that_works',
        avgInputTokens:     991808,
        avgOutputTokens:    8192,
      }),
    );
    const flashLiteFound = candidates.some(c => c.model.id === 'gemini-3.5-flash-lite');
    expect(flashLiteFound).toBe(true);
  });

  it('includes a model at the exact output limit boundary', () => {
    const candidates = filterEligibleCandidates(
      makeLine({
        taskType:           'chat',
        qualityRequirement: 'cheapest_that_works',
        avgInputTokens:     500,
        avgOutputTokens:    8192,
      }),
    );
    const flashLiteFound = candidates.some(c => c.model.id === 'gemini-3.5-flash-lite');
    expect(flashLiteFound).toBe(true);
  });

  it('excludes a model when total tokens exceed its context window by one', () => {
    const candidates = filterEligibleCandidates(
      makeLine({
        taskType:           'chat',
        qualityRequirement: 'cheapest_that_works',
        avgInputTokens:     991809,
        avgOutputTokens:    8192,
      }),
    );
    const flashLiteFound = candidates.some(c => c.model.id === 'gemini-3.5-flash-lite');
    expect(flashLiteFound).toBe(false);
  });
});


describe('edge cases', () => {

  it('returns an empty array when no model passes all gates', () => {
    const candidates = filterEligibleCandidates(
      makeLine({
        taskType:           'rag_qa',
        qualityRequirement: 'must_stay_frontier',
      }),
    );
    expect(candidates).toHaveLength(0);
  });

  it('returns no duplicate models', () => {
    const candidates = filterEligibleCandidates(
      makeLine({ qualityRequirement: 'cheapest_that_works' }),
    );
    const ids = candidates.map(c => `${c.model.providerId}/${c.model.id}`);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });
});
