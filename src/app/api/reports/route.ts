import { readJsonBody } from '@/lib/api/json-body';
import { reportResponse } from '@/lib/api/responses';
import { enforceReportCreateLimit } from '@/lib/reports/rate-limit';
import { createReport } from '@/lib/reports/service';

export async function POST(request: Request): Promise<Response> {
  return reportResponse('create', async () => {
    await enforceReportCreateLimit(request.headers);
    const { slug, created } = await createReport(await readJsonBody(request));
    return { data: { slug }, status: created ? 201 : 200 };
  });
}
