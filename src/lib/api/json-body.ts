import { ApiError } from './responses';

const MAX_BODY_BYTES = 16 * 1024;
const BODY_TIMEOUT_MS = 5_000;

export async function readJsonBody(
  request: Request,
  invalidBody: 'INVALID_REQUEST' | 'INVALID_INTAKE' | 'INVALID_LEAD' = 'INVALID_REQUEST',
): Promise<unknown> {
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase();
  const encoding = request.headers.get('content-encoding')?.trim().toLowerCase();
  if (mediaType !== 'application/json' || (encoding && encoding !== 'identity')) {
    throw new ApiError('UNSUPPORTED_MEDIA_TYPE');
  }

  const declaredLength = request.headers.get('content-length');
  if (declaredLength !== null && !/^\d+$/.test(declaredLength)) throw new ApiError(invalidBody);
  if (Number(declaredLength) > MAX_BODY_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE');
  if (!request.body) throw new ApiError(invalidBody);

  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const cancel = () => { void reader.cancel().catch(() => {}); };
  const timer = AbortSignal.timeout(BODY_TIMEOUT_MS);
  timer.addEventListener('abort', cancel, { once: true });
  let bytes = 0;
  let json = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (timer.aborted) throw new ApiError('REQUEST_TIMEOUT');
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE');
      json += decoder.decode(value, { stream: true });
    }
    return JSON.parse(json + decoder.decode());
  } catch (error) {
    cancel();
    throw error instanceof ApiError ? error : new ApiError(invalidBody);
  } finally {
    timer.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}
