import { randomUUID } from 'node:crypto';

const errors = {
  INVALID_REQUEST: { status: 400, message: 'Submit valid workloads and accept public sharing.' },
  INVALID_WORKLOAD: { status: 400, message: 'A workload is incompatible with its selected catalog model.' },
  INVALID_SCENARIO_APPROVAL: { status: 400, message: 'The scenario approval is unavailable for these workloads and catalog version.' },
  REPORT_NOT_FOUND: { status: 404, message: 'Report not found.' },
  REQUEST_TIMEOUT: { status: 408, message: 'The request body took too long to arrive.' },
  STALE_CATALOG: { status: 409, message: 'Refresh the model catalog and review your workloads.' },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'The request body exceeds 16 KiB.' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: 'Send an uncompressed application/json request.' },
  RATE_LIMITED: { status: 429, message: 'Too many report requests. Try again later.' },
  RATE_LIMIT_UNAVAILABLE: { status: 503, message: 'Report creation is temporarily unavailable.' },
  REPORT_UNAVAILABLE: { status: 503, message: 'The report service is temporarily unavailable.' },
  INVALID_INTAKE: { status: 400, message: 'Submit a workload description between 1 and 4,000 characters.' },
  INTAKE_RATE_LIMITED: { status: 429, message: 'Too many intake requests. Try again later.' },
  INTAKE_RATE_LIMIT_UNAVAILABLE: { status: 503, message: 'The intake request limit is temporarily unavailable.' },
  INTAKE_BUDGET_EXHAUSTED: { status: 429, message: 'The daily AI budget has been reached.' },
  INTAKE_BUDGET_UNAVAILABLE: { status: 503, message: 'AI budget checks are temporarily unavailable.' },
  INTAKE_UNAVAILABLE: { status: 503, message: 'AI intake is temporarily unavailable.' },
  INTAKE_INVALID_DRAFT: { status: 503, message: 'AI intake could not produce a valid draft.' },
  INTAKE_TIMEOUT: { status: 504, message: 'AI intake took too long to respond.' },
  INVALID_LEAD: { status: 400, message: 'Submit a valid email address, report, intent, and consent.' },
  LEAD_RATE_LIMITED: { status: 429, message: 'Too many lead submissions. Try again later.' },
  LEAD_RATE_LIMIT_UNAVAILABLE: { status: 503, message: 'Lead capture is temporarily unavailable.' },
  LEAD_EMAIL_RATE_LIMITED: { status: 429, message: 'The report email limit has been reached.' },
  LEAD_UNAVAILABLE: { status: 503, message: 'Lead capture is temporarily unavailable. Your report link still works.' },
} as const;

const fallbackCodes = {
  create: 'REPORT_UNAVAILABLE',
  read: 'REPORT_UNAVAILABLE',
  preview: 'REPORT_UNAVAILABLE',
  intake: 'INTAKE_UNAVAILABLE',
  lead: 'LEAD_UNAVAILABLE',
} as const;

export class ApiError extends Error {
  constructor(readonly code: keyof typeof errors, readonly retryAfter?: number) {
    super(errors[code].message);
  }
}

export async function apiResponse<T>(
  operation: keyof typeof fallbackCodes,
  run: (requestId: string) => Promise<{ data: T; status: number } | Response>,
): Promise<Response> {
  const requestId = randomUUID();
  const headers = new Headers({
    'X-Request-Id': requestId,
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
  });

  try {
    const result = await run(requestId);
    if (result instanceof Response) {
      headers.forEach((value, key) => result.headers.set(key, value));
      return result;
    }
    return Response.json({ data: result.data }, { status: result.status, headers });
  } catch (error) {
    const { code, retryAfter } = error instanceof ApiError ? error : new ApiError(fallbackCodes[operation]);
    const { status, message } = errors[code];
    if (status >= 500) console.error({ operation, code, requestId });
    if (retryAfter !== undefined) headers.set('Retry-After', String(retryAfter));
    const guidance = operation === 'intake' ? ' You can enter your workloads manually.' : '';
    return Response.json({ error: { code, message: message + guidance } }, { status, headers });
  }
}
