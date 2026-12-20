import type { QualityRequirement, TaskType } from '@/lib/validation/contracts';
import type { DraftField } from './workload-draft';

export const taskLabels = {
  chat: 'Chat and support',
  classification_extraction: 'Classification or extraction',
  summarization: 'Summarization',
  code_generation: 'Code generation',
  rag_qa: 'Retrieval and question answering',
  agentic_multi_step: 'Agents and multi-step workflows',
} satisfies Record<TaskType, string>;

export const qualityLabels = {
  must_stay_frontier: 'Must stay frontier',
  good_enough: 'Good enough for this task',
  cheapest_that_works: 'Cheapest that works',
} satisfies Record<QualityRequirement, string>;

export const fieldLabels = {
  providerId: 'Provider',
  modelId: 'Current model',
  monthlyRequests: 'Monthly requests',
  avgInputTokens: 'Average input tokens',
  avgOutputTokens: 'Average output tokens',
  taskType: 'Task type',
  qualityRequirement: 'Quality requirement',
  repeatedPrefixPercent: 'Repeated input prefix (%)',
  batchEligiblePercent: 'Batch-eligible requests (%)',
} satisfies Record<DraftField, string>;
