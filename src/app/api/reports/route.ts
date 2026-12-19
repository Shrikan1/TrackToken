import { readJsonBody } from '@/lib/api/json-body';
import { apiResponse } from '@/lib/api/responses';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { createReport } from '@/lib/reports/service';

export async function POST(request: Request): Promise<Response> {
  return apiResponse('create', async () => {
    await enforceRateLimit('report', request.headers);
    const { slug, created } = await createReport(await readJsonBody(request));
    return { data: { slug }, status: created ? 201 : 200 };
  });
}
