import 'server-only';

import { createHash } from 'node:crypto';
import { ApiError } from '../api/responses';
import { getCatalog, resolveWorkloadPricing } from '../catalog';
import { getDatabase } from '../db/client';
import { ENGINE_VERSION, optimizeWorkloads } from '../engine';
import { CreateReportRequest, REPORT_SCHEMA_VERSION, ReportSlug } from '../validation/contracts';
import { findPublicReport, insertReport } from './repository';

export async function createReport(input: unknown) {
  const request = CreateReportRequest.safeParse(input);
  if (!request.success) throw new ApiError('INVALID_REQUEST');

  const catalogVersion = getCatalog().version;
  if (request.data.catalogVersion !== catalogVersion) throw new ApiError('STALE_CATALOG');
  const workloads = request.data.workloads.map(line => ({ ...line, id: line.id.toLowerCase() }));

  for (const line of workloads) {
    const pricing = resolveWorkloadPricing(line);
    if (!pricing.ok || line.avgOutputTokens > pricing.model.maxOutputTokens ||
        line.avgInputTokens + line.avgOutputTokens > pricing.model.maxContextTokens) {
      throw new ApiError('INVALID_WORKLOAD');
    }
  }

  const optimization = optimizeWorkloads(workloads);
  if (!optimization.ok) throw new ApiError('REPORT_UNAVAILABLE');

  // Build the digest from parsed values in contract order and retain the workload list order.
  const fingerprint = createHash('sha256').update(JSON.stringify([
    REPORT_SCHEMA_VERSION, ENGINE_VERSION, catalogVersion, workloads,
  ])).digest('hex');

  return insertReport(getDatabase(), {
    fingerprint,
    catalogVersion,
    engineVersion: ENGINE_VERSION,
    schemaVersion: REPORT_SCHEMA_VERSION,
    workloads,
    result: optimization.value.result,
  });
}

export async function getPublicReport(slug: string) {
  if (!ReportSlug.safeParse(slug).success) throw new ApiError('REPORT_NOT_FOUND');
  const report = await findPublicReport(getDatabase(), slug);
  if (!report) throw new ApiError('REPORT_NOT_FOUND');
  return report;
}
