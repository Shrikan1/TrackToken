import { z } from 'zod';
import { IntakeDraftLine, IntakeRequest, MAX_WORKLOADS, PricingCatalog, WorkloadLine } from '@/lib/validation/contracts';
import type { CalculatorCatalog } from './catalog';
import type { WorkloadDraft } from './workload-draft';

const ExtractedWorkload = IntakeDraftLine.extend({ id: WorkloadLine.shape.id });
const IntakeResponse = z.strictObject({
  data: z.strictObject({
    catalogVersion: PricingCatalog.shape.version,
    workloads: z.array(ExtractedWorkload).min(1).max(MAX_WORKLOADS).refine(lines =>
      new Set(lines.map(line => line.id.toLowerCase())).size === lines.length,
    ),
  }),
});
const IntakeError = z.object({ error: z.object({ code: z.string() }) });

export type IntakePreview = { catalogVersion: string; workloads: WorkloadDraft[] };
type IntakeResult =
  | { kind: 'preview'; preview: IntakePreview }
  | { kind: 'error'; message: string; retryAfterSeconds?: number };

const percentage = new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 21 });

function toDraft(line: z.infer<typeof ExtractedWorkload>): WorkloadDraft {
  const percent = (value: number | null) => {
    if (value === null) return '';
    const formatted = percentage.format(Number((value * 100).toPrecision(15)));
    return value > 0 && formatted === '0' ? '' : formatted;
  };
  const repeatedPrefixPercent = percent(line.repeatedPrefixShare.value);
  const batchEligiblePercent = percent(line.batchEligibleShare.value);
  return {
    id: line.id,
    providerId: line.providerId.value ?? '',
    modelId: line.modelId.value ?? '',
    monthlyRequests: String(line.monthlyRequests.value ?? ''),
    avgInputTokens: String(line.avgInputTokens.value ?? ''),
    avgOutputTokens: String(line.avgOutputTokens.value ?? ''),
    taskType: line.taskType.value ?? '',
    qualityRequirement: line.qualityRequirement.value ?? '',
    repeatedPrefixPercent,
    batchEligiblePercent,
    origins: {
      providerId: line.providerId.origin,
      modelId: line.modelId.origin,
      monthlyRequests: line.monthlyRequests.origin,
      avgInputTokens: line.avgInputTokens.origin,
      avgOutputTokens: line.avgOutputTokens.origin,
      taskType: line.taskType.origin,
      qualityRequirement: line.qualityRequirement.origin,
      repeatedPrefixPercent: repeatedPrefixPercent ? line.repeatedPrefixShare.origin : 'unknown',
      batchEligiblePercent: batchEligiblePercent ? line.batchEligibleShare.origin : 'unknown',
    },
  };
}

const invalidDraft = 'AI could not prepare a usable workload preview. Try a clearer description or enter the workloads manually.';
const staleCatalog = 'AI used a different model catalog. Reload to get the current catalog, or enter your workloads manually.';

export function readIntakePreview(body: unknown, catalog: CalculatorCatalog): IntakeResult {
  const parsed = IntakeResponse.safeParse(body);
  if (!parsed.success) return { kind: 'error', message: invalidDraft };
  const { catalogVersion, workloads } = parsed.data.data;
  if (catalogVersion !== catalog.version) return { kind: 'error', message: staleCatalog };
  for (const line of workloads) {
    const providerId = line.providerId.value;
    const modelId = line.modelId.value;
    if ((providerId && !catalog.models.some(model => model.providerId === providerId)) ||
        (modelId && !catalog.models.some(model => model.id === modelId && model.providerId === providerId))) {
      return { kind: 'error', message: invalidDraft };
    }
  }
  return { kind: 'preview', preview: { catalogVersion, workloads: workloads.map(toDraft) } };
}

export async function requestIntake(description: string, catalog: CalculatorCatalog, signal: AbortSignal): Promise<IntakeResult> {
  const input = IntakeRequest.safeParse({ description });
  if (!input.success) return { kind: 'error', message: 'Enter a workload description between 1 and 4,000 characters.' };
  const timeout = AbortSignal.timeout(15_000);
  try {
    const response = await fetch('/api/intake', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input.data),
      signal: AbortSignal.any([signal, timeout]),
    });
    const body: unknown = await response.json().catch(() => null);
    if (response.ok) return readIntakePreview(body, catalog);
    const error = IntakeError.safeParse(body);
    const code = error.data?.error.code;
    if (code === 'INTAKE_BUDGET_EXHAUSTED') {
      return { kind: 'error', message: 'AI has reached its daily budget. You can still enter workloads manually.' };
    }
    if (response.status === 429) {
      const header = response.headers.get('Retry-After') ?? '';
      const seconds = /^\d{1,6}$/.test(header) ? Number(header) : 0;
      return {
        kind: 'error',
        message: seconds
          ? `Too many AI requests. Try again in about ${seconds} seconds or continue manually.`
          : 'Too many AI requests. Try again later or continue manually.',
        retryAfterSeconds: seconds || undefined,
      };
    }
    if (response.status === 504 || response.status === 408) return { kind: 'error', message: timeoutMessage };
    if (code === 'INTAKE_INVALID_DRAFT') return { kind: 'error', message: invalidDraft };
    return { kind: 'error', message: unavailableMessage };
  } catch {
    return { kind: 'error', message: timeout.aborted ? timeoutMessage : unavailableMessage };
  }
}

const timeoutMessage = 'AI took too long to respond. Try again or continue manually.';
const unavailableMessage = 'AI intake is temporarily unavailable. You can still enter workloads manually.';
