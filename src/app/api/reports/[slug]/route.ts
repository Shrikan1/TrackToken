import { apiResponse } from '@/lib/api/responses';
import { getPublicReport } from '@/lib/reports/service';

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await params;
  return apiResponse('read', async () => ({ data: await getPublicReport(slug), status: 200 }));
}
