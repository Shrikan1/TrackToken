import type { IntakeDraft } from '../../src/lib/validation/contracts';

const explicit = <Value>(value: Value) => ({ value, origin: 'explicit' as const });
const inferred = <Value>(value: Value) => ({ value, origin: 'inferred' as const, reason: 'fixture evidence' });
const unknown = { value: null, origin: 'unknown' as const };

export const extractedWorkload = {
  id: '7b2f7a9a-78d2-44a3-9c55-8e702898904a',
  providerId: inferred('openai'),
  modelId: explicit('gpt-6.2-sol'),
  monthlyRequests: explicit(12000),
  avgInputTokens: explicit(1500),
  avgOutputTokens: unknown,
  taskType: { ...inferred('classification_extraction'), value: 'classification_extraction' },
  qualityRequirement: { ...explicit('good_enough'), value: 'good_enough' },
  repeatedPrefixShare: explicit(0.29),
  batchEligibleShare: explicit(0),
} satisfies IntakeDraft['workloads'][number] & { id: string };
