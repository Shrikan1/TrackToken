import { randomUUID } from 'node:crypto';

const errors = {
  INVALID_REQUEST: { status: 400, message: 'Submit valid workloads and accept public sharing.' },
  INVALID_WORKLOAD: { status: 400, message: 'A workload is incompatible with its selected catalog model.' },
  REPORT_NOT_FOUND: { status: 404, message: 'Report not found.' },
  REQUEST_TIMEOUT: { status: 408, message: 'The request body took too long to arrive.' },
  STALE_CATALOG: { status: 409, message: 'Refresh the model catalog and review your workloads.' },
  PAYLOAD_TOO_LARGE: { status: 413, message: 'The request body exceeds 16 KiB.' },
  UNSUPPORTED_MEDIA_TYPE: { status: 415, message: 'Send an uncompressed application/json request.' },
  RATE_LIMITED: { status: 429, message: 'Too many report requests. Try again later.' },
  RATE_LIMIT_UNAVAILABLE: { status: 503, message: 'Report creation is temporarily unavailable.' },
  REPORT_UNAVAILABLE: { status: 503, message: 'The report service is temporarily unavailable.' },
} as const;

export class ApiError extends Error {
  constructor(readonly code: keyof typeof errors, readonly retryAfter?: number) {
    super(errors[code].message);
  }
}

export async function reportResponse<T>(
  operation: 'create' | 'read',
  run: () => Promise<{ data: T; status: number }>,
): Promise<Response> {
  const requestId = randomUUID();
  const headers = new Headers({
    'X-Request-Id': requestId,
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
  });

  try {
    const { data, status } = await run();
    return Response.json({ data }, { status, headers });
  } catch (error) {
    const { code, retryAfter } = error instanceof ApiError ? error : new ApiError('REPORT_UNAVAILABLE');
    const { status, message } = errors[code];
    if (status >= 500) console.error({ operation, code, requestId });
    if (retryAfter !== undefined) headers.set('Retry-After', String(retryAfter));
    return Response.json({ error: { code, message } }, { status, headers });
  }
}
