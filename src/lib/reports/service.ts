import 'server-only';

import { createHash } from 'node:crypto';
import { ApiError } from '../api/responses';
import { getCatalog, resolveWorkloadPricing } from '../catalog';
import { getDatabase } from '../db/client';
import { ENGINE_VERSION, optimizeWorkloads } from '../engine';
import { CreateReportRequest, REPORT_SCHEMA_VERSION, ReportSlug, ResultSnapshot } from '../validation/contracts';
import { findPublicReport, insertReport } from './repository';
import { getOptimizationOptions, getScenarioApproval } from './scenario-approvals';
import { collectScenarioEvidence } from './scenario-evidence';

export async function createReport(input: unknown) {
  const request = CreateReportRequest.safeParse(input);
  if (!request.success) throw new ApiError('INVALID_REQUEST');

  const catalog = getCatalog();
  const catalogVersion = catalog.version;
  if (request.data.catalogVersion !== catalogVersion) throw new ApiError('STALE_CATALOG');
  const workloads = request.data.workloads.map(line => ({ ...line, id: line.id.toLowerCase() }));

  for (const line of workloads) {
    const pricing = resolveWorkloadPricing(line);
    if (!pricing.ok || line.avgOutputTokens > pricing.model.maxOutputTokens ||
        line.avgInputTokens + line.avgOutputTokens > pricing.model.maxContextTokens) {
      throw new ApiError('INVALID_WORKLOAD');
    }
  }

  const approval = request.data.scenarioApprovalId &&
    getScenarioApproval(request.data.scenarioApprovalId, catalogVersion, workloads);
  const options = approval ? getOptimizationOptions(workloads, approval) : undefined;
  const optimization = optimizeWorkloads(workloads, options);
  if (!optimization.ok) throw new ApiError('REPORT_UNAVAILABLE');

  const result = approval
    ? ResultSnapshot.parse({
      ...optimization.value.result,
      evidence: collectScenarioEvidence(optimization.value.decisions, catalog, approval),
    })
    : optimization.value.result;

  // Build the digest from parsed values in contract order and retain the workload list order.
  const fingerprint = createHash('sha256').update(JSON.stringify([
    REPORT_SCHEMA_VERSION, ENGINE_VERSION, catalogVersion, workloads,
    ...(approval ? [approval] : []),
  ])).digest('hex');

  return insertReport(getDatabase(), {
    fingerprint,
    catalogVersion,
    engineVersion: ENGINE_VERSION,
    schemaVersion: REPORT_SCHEMA_VERSION,
    workloads,
    result,
  });
}

export async function getPublicReport(slug: string) {
  if (!ReportSlug.safeParse(slug).success) throw new ApiError('REPORT_NOT_FOUND');
  const report = await findPublicReport(getDatabase(), slug);
  if (!report) throw new ApiError('REPORT_NOT_FOUND');
  return report;
}
