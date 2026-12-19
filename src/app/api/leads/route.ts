import { after } from 'next/server';
import { readJsonBody } from '@/lib/api/json-body';
import { ApiError, apiResponse } from '@/lib/api/responses';
import { getLeadDatabase } from '@/lib/db/client';
import { saveLead } from '@/lib/leads/repository';
import { deliverReportEmail } from '@/lib/leads/service';
import { reportPath } from '@/lib/reports/links';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { CreateLeadRequest } from '@/lib/validation/contracts';

export async function POST(request: Request): Promise<Response> {
  return apiResponse('lead', async requestId => {
    await enforceRateLimit('lead', request.headers);
    const parsed = CreateLeadRequest.safeParse(await readJsonBody(request, 'INVALID_LEAD'));
    if (!parsed.success) throw new ApiError('INVALID_LEAD');

    const { intent, reportSlug, email } = parsed.data;
    const reportId = await saveLead(getLeadDatabase(), parsed.data);
    if (intent === 'save_report') {
      after(() => deliverReportEmail({ reportId, slug: reportSlug, email }, requestId));
    }
    return { data: { status: 'received', reportPath: reportPath(reportSlug) }, status: 202 };
  });
}
