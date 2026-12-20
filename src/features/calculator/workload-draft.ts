import { z } from 'zod';
import { MAX_WORKLOADS, PricingCatalog, WorkloadLine } from '@/lib/validation/contracts';

export const MAX_NUMBER_LENGTH = 24;
const StoredNumber = z.string().max(MAX_NUMBER_LENGTH).regex(/^[\d.,+-]*$/);
const blank = z.literal('');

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
});

export const SavedDraft = z.strictObject({
  workloads: z.array(StoredWorkload).min(1).max(MAX_WORKLOADS).refine(workloads =>
    new Set(workloads.map(workload => workload.id.toLowerCase())).size === workloads.length,
  ),
  catalogVersion: PricingCatalog.shape.version.nullable(),
});

export type WorkloadDraft = z.infer<typeof StoredWorkload>;
export type DraftField = Exclude<keyof WorkloadDraft, 'id'>;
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
  };
}
