import { z } from 'zod';
import { MAX_WORKLOADS, PricingCatalog, WorkloadLine } from '@/lib/validation/contracts';

export const MAX_NUMBER_LENGTH = 24;
const StoredNumber = z.string().max(MAX_NUMBER_LENGTH).regex(/^[\d.,+-]*$/);
const blank = z.literal('');

export const draftFieldOrder = [
  'providerId', 'modelId', 'monthlyRequests', 'avgInputTokens', 'avgOutputTokens',
  'taskType', 'qualityRequirement', 'repeatedPrefixPercent', 'batchEligiblePercent',
] as const;
const DraftField = z.enum(draftFieldOrder);
const DraftOrigins = z.partialRecord(DraftField, z.enum(['explicit', 'inferred', 'unknown', 'confirmed']));

export const StoredWorkload = z.strictObject({
  id: WorkloadLine.shape.id,
  providerId: WorkloadLine.shape.providerId.or(blank),
  modelId: WorkloadLine.shape.modelId.or(blank),
  monthlyRequests: StoredNumber,
  avgInputTokens: StoredNumber,
  avgOutputTokens: StoredNumber,
  taskType: WorkloadLine.shape.taskType.or(blank),
  qualityRequirement: WorkloadLine.shape.qualityRequirement.or(blank),
  repeatedPrefixPercent: StoredNumber,
  batchEligiblePercent: StoredNumber,
  origins: DraftOrigins.optional(),
});

export const SavedDraft = z.strictObject({
  workloads: z.array(StoredWorkload).min(1).max(MAX_WORKLOADS).refine(workloads =>
    new Set(workloads.map(workload => workload.id.toLowerCase())).size === workloads.length,
  ),
  catalogVersion: PricingCatalog.shape.version.nullable(),
});

export type WorkloadDraft = z.infer<typeof StoredWorkload>;
export type DraftField = z.infer<typeof DraftField>;
export type FieldOrigin = NonNullable<z.infer<typeof DraftOrigins>[DraftField]>;
export type SavedDraft = z.infer<typeof SavedDraft>;

export function emptyWorkload(): WorkloadDraft {
  return {
    id: crypto.randomUUID(),
    providerId: '',
    modelId: '',
    monthlyRequests: '',
    avgInputTokens: '',
    avgOutputTokens: '',
    taskType: '',
    qualityRequirement: '',
    repeatedPrefixPercent: '',
    batchEligiblePercent: '',
  };
}

function storedNumber(value: string): string {
  const result = StoredNumber.safeParse(value.trim());
  return result.success ? result.data : '';
}

export function retainWorkloadInputs(workload: WorkloadDraft): WorkloadDraft {
  return {
    id: workload.id,
    providerId: workload.providerId,
    modelId: workload.modelId,
    taskType: workload.taskType,
    qualityRequirement: workload.qualityRequirement,
    monthlyRequests: storedNumber(workload.monthlyRequests),
    avgInputTokens: storedNumber(workload.avgInputTokens),
    avgOutputTokens: storedNumber(workload.avgOutputTokens),
    repeatedPrefixPercent: storedNumber(workload.repeatedPrefixPercent),
    batchEligiblePercent: storedNumber(workload.batchEligiblePercent),
    ...(workload.origins && { origins: workload.origins }),
  };
}

export function needsInferenceReview(workload: WorkloadDraft) {
  return Object.values(workload.origins ?? {}).includes('inferred');
}

export function applyWorkloadEdit(previous: WorkloadDraft, updated: WorkloadDraft): WorkloadDraft {
  if (!previous.origins) return updated;
  const origins = { ...previous.origins };
  for (const field of draftFieldOrder) {
    if (previous[field] !== updated[field]) delete origins[field];
  }
  return { ...updated, origins };
}
