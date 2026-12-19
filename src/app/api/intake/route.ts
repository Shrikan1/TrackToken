import { readJsonBody } from '@/lib/api/json-body';
import { ApiError, apiResponse } from '@/lib/api/responses';
import { extractWorkload } from '@/lib/ai/extract-workload';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { IntakeRequest } from '@/lib/validation/contracts';

export async function POST(request: Request): Promise<Response> {
  return apiResponse('intake', async requestId => {
    await enforceRateLimit('intake', request.headers);
    const body = IntakeRequest.safeParse(await readJsonBody(request, 'INVALID_INTAKE'));
    if (!body.success) throw new ApiError('INVALID_INTAKE');
    return { data: await extractWorkload(body.data.description, requestId), status: 200 };
  });
}
