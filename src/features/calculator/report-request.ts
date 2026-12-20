import { z } from 'zod';
import { CreateReportRequest, ReportSlug } from '@/lib/validation/contracts';
import { CalculatorCatalog } from './catalog';

export const ManualReportRequest = CreateReportRequest.omit({ scenarioApprovalId: true });
export type ManualReportRequest = z.infer<typeof ManualReportRequest>;

const ReportCreated = z.object({ data: z.object({ slug: ReportSlug }) });
const ReportError = z.object({ error: z.object({ code: z.string() }) });
const CatalogResponse = z.object({ data: CalculatorCatalog });

type ReportOutcome =
  | { kind: 'created'; slug: string }
  | { kind: 'stale' }
  | { kind: 'limited'; retryAfterSeconds?: number }
  | { kind: 'error'; message: string };

export async function createManualReport(input: ManualReportRequest, signal?: AbortSignal): Promise<ReportOutcome> {
  const request = ManualReportRequest.safeParse(input);
  if (!request.success) {
    return { kind: 'error', message: 'Check the workloads and confirm the public report disclosure.' };
  }
  try {
    const response = await fetch('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request.data),
      signal: requestSignal(signal),
    });
    if (response.status === 429) {
      const header = response.headers.get('Retry-After') ?? '';
      const seconds = /^\d{1,6}$/.test(header) ? Number(header) : 0;
      return { kind: 'limited', retryAfterSeconds: seconds > 0 ? seconds : undefined };
    }
    const body: unknown = await response.json().catch(() => null);
    if (response.status === 200 || response.status === 201) {
      const result = ReportCreated.safeParse(body);
      if (result.success) return { kind: 'created', slug: result.data.data.slug };
    }
    const error = ReportError.safeParse(body);
    if (response.status === 409 && error.success && error.data.error.code === 'STALE_CATALOG') return { kind: 'stale' };
    if (error.success && error.data.error.code === 'INVALID_WORKLOAD') {
      return { kind: 'error', message: 'A workload does not fit the selected model. Review the models and token counts before trying again.' };
    }
    return { kind: 'error', message: 'The report could not be created. Your draft is still here. Try again.' };
  } catch {
    return { kind: 'error', message: 'The report request did not finish. Check your connection and try again with the same draft.' };
  }
}

export async function fetchCalculatorCatalog(signal?: AbortSignal): Promise<CalculatorCatalog | null> {
  try {
    const response = await fetch('/api/models', { cache: 'no-store', signal: requestSignal(signal) });
    if (!response.ok) return null;
    const result = CatalogResponse.safeParse(await response.json());
    return result.success ? result.data.data : null;
  } catch {
    return null;
  }
}

function requestSignal(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(15_000);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
}
