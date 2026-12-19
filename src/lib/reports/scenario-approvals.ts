import 'server-only';

import { z } from 'zod';
import { ApiError } from '../api/responses';
import { getModel } from '../catalog';
import type { OptimizationOptions } from '../engine';
import { EvaluationSource, ModelIdentity, ScenarioApprovalId, WorkloadLine } from '../validation/contracts';

const WorkloadScope = z.object(WorkloadLine.shape).omit({ id: true }).strict();
const EvaluatedModel = ModelIdentity.extend({ evaluation: EvaluationSource }).strict();
const EvaluatedModels = z.array(EvaluatedModel).max(10).refine(models =>
  new Set(models.map(model => `${model.providerId}:${model.modelId}`)).size === models.length,
);
const ApprovedWorkload = z.object({
  scope: WorkloadScope,
  replacements: EvaluatedModels.default([]),
  routing: z.object({
    routablePercent: z.number().int().min(1).max(99),
    rationale: z.string().trim().min(1).max(300),
    candidates: EvaluatedModels.min(1),
  }).strict().optional(),
}).strict();

const ApprovalProfiles = z.array(z.object({
  id: ScenarioApprovalId,
  catalogVersion: z.string().min(1).max(100),
  workloads: z.array(ApprovedWorkload).min(1).max(10),
  committedCapacityModels: z.array(ModelIdentity).max(20).default([]),
}).strict()).max(25);

export type ScenarioApproval = z.infer<typeof ApprovalProfiles>[number];

function parseProfiles(config: string) {
  try {
    return ApprovalProfiles.parse(JSON.parse(config));
  } catch {
    throw new ApiError('REPORT_UNAVAILABLE');
  }
}

export function getScenarioApproval(
  id: string,
  catalogVersion: string,
  workloads: readonly WorkloadLine[],
): ScenarioApproval {
  const profiles = parseProfiles(process.env.REPORT_SCENARIO_APPROVALS || '[]');
  const matches = profiles.filter(profile => profile.id === id && profile.catalogVersion === catalogVersion);
  if (matches.length !== 1) throw new ApiError('INVALID_SCENARIO_APPROVAL');
  const [approval] = matches;

  const scopeMatches = workloads.length === approval.workloads.length && workloads.every((workload, index) => {
    const scope = approval.workloads[index].scope;
    return Object.entries(scope).every(([field, value]) => workload[field as keyof typeof scope] === value);
  });
  if (!scopeMatches) throw new ApiError('INVALID_SCENARIO_APPROVAL');

  if (approval.committedCapacityModels.some(({ providerId, modelId }) =>
    getModel(providerId, modelId)?.optimizationSupport !== 'supported',
  )) {
    throw new ApiError('REPORT_UNAVAILABLE');
  }

  return approval;
}

export function getOptimizationOptions(
  workloads: readonly WorkloadLine[],
  approval: ScenarioApproval,
): OptimizationOptions {
  return {
    committedCapacityModels: approval.committedCapacityModels,
    byWorkload: Object.fromEntries(workloads.map((line, index) => {
      const { replacements, routing } = approval.workloads[index];
      return [line.id, {
        replacementModels: replacements.map(({ providerId, modelId }) => ({ providerId, modelId })),
        ...(routing && {
          routing: {
            workloadId: line.id,
            catalogVersion: approval.catalogVersion,
            distribution: {
              routableShare: routing.routablePercent / 100,
              retainedShare: (100 - routing.routablePercent) / 100,
            },
            verifiedCandidates: routing.candidates.map(({ providerId, modelId, evaluation }) => ({
              providerId,
              modelId,
              taskType: line.taskType,
              qualityRequirement: line.qualityRequirement,
              evidenceId: evaluation.id,
            })),
          },
        }),
      }];
    })),
  };
}
