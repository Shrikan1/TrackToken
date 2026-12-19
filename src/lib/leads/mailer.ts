import 'server-only';

import { z } from 'zod';
import { getAppOrigin, reportPath } from '../reports/links';
import type { EmailDelivery } from './repository';

const AcceptedEmail = z.object({ id: z.uuid() });
const QuotaRejection = z.object({
  name: z.enum(['daily_quota_exceeded', 'monthly_quota_exceeded', 'rate_limit_exceeded']),
});
const rejectionStatuses = new Set([400, 401, 403, 404, 405, 422]);

export function prepareReportEmail(slug: string): (recipient: string, leadId: string) => Promise<EmailDelivery> {
  const sender = z.email().safeParse(process.env.EMAIL_FROM?.trim());
  const key = process.env.RESEND_API_KEY?.trim();
  const origin = getAppOrigin();
  if (!sender.success || !key || !/^re_[A-Za-z0-9_-]+$/.test(key) || !origin) {
    throw new Error('Invalid report email configuration.');
  }
  const url = new URL(reportPath(slug), origin).href;

  return async (recipient, leadId) => {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `report-email/${leadId}`,
        },
        body: JSON.stringify({
          from: `TrackToken <${sender.data}>`,
          to: [recipient],
          subject: 'Your TrackToken report',
          text: `You requested a copy of your TrackToken report.\n\nView your report: ${url}\n\nAnyone with the link can open it.`,
        }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) {
        const accepted = AcceptedEmail.parse(await response.json());
        return { status: 'accepted', messageId: accepted.id };
      }
      if (response.status === 429 && QuotaRejection.safeParse(await response.json()).success) {
        return { status: 'pending' };
      }
      return { status: rejectionStatuses.has(response.status) ? 'failed' : 'unknown' };
    } catch {
      return { status: 'unknown' };
    }
  };
}
