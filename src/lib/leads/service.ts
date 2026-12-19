import 'server-only';

import { getLeadDatabase } from '../db/client';
import { reserveEmailQuota } from '../security/email-quota';
import { enforceReportEmailLimit } from '../security/rate-limit';
import { prepareReportEmail } from './mailer';
import { claimReportEmail, recordReportEmail } from './repository';

export async function deliverReportEmail(
  { reportId, slug, email }: { reportId: string; slug: string; email: string },
  requestId: string,
): Promise<void> {
  try {
    const send = prepareReportEmail(slug);
    const leadId = await claimReportEmail(getLeadDatabase(), reportId, email);
    if (!leadId) return;

    const allowed = await enforceReportEmailLimit(email)
      .then(() => reserveEmailQuota(requestId))
      .catch(() => false);
    const delivery = allowed ? await send(email, leadId) : { status: 'pending' as const };
    await recordReportEmail(getLeadDatabase(), leadId, delivery);
    if (delivery.status !== 'accepted') {
      console.warn({ operation: 'lead.email', status: delivery.status, requestId });
    }
  } catch {
    // A claim with an uncertain outcome stays fenced off from subsequent requests.
    console.error({ operation: 'lead.email', code: 'LEAD_EMAIL_UNAVAILABLE', requestId });
  }
}
