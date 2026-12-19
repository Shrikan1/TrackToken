import 'server-only';

import nodemailer from 'nodemailer';
import { z } from 'zod';
import { getAppOrigin, reportPath } from '../reports/links';
import type { EmailDelivery } from './repository';

const SmtpError = z.object({
  code: z.string().optional(),
  responseCode: z.number().int().min(400).max(599).optional(),
});

export function prepareReportEmail(slug: string): (recipient: string) => Promise<EmailDelivery> {
  const sender = z.email().safeParse(process.env.GMAIL_SMTP_USER?.trim());
  const password = process.env.GMAIL_SMTP_APP_PASSWORD?.replace(/\s+/g, '');
  const origin = getAppOrigin();
  if (!sender.success || !password || !/^[a-zA-Z0-9]{16}$/.test(password) || !origin) {
    throw new Error('Invalid report email configuration.');
  }
  const url = new URL(reportPath(slug), origin).href;

  return async recipient => {
    try {
      const transport = nodemailer.createTransport({
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        auth: { user: sender.data, pass: password },
        tls: { rejectUnauthorized: true },
        disableFileAccess: true,
        disableUrlAccess: true,
      });
      const result = await transport.sendMail({
        from: { name: 'TrackToken', address: sender.data },
        to: { name: '', address: recipient },
        subject: 'Your TrackToken report',
        text: `You requested a copy of your TrackToken report.\n\nView your report: ${url}\n\nAnyone with the link can open it.`,
        signal: AbortSignal.timeout(10_000),
      });
      if (result.accepted.length === 1 && result.rejected.length === 0) {
        return { status: 'accepted', messageId: result.messageId };
      }
      return { status: result.rejected.length === 1 && result.accepted.length === 0 ? 'failed' : 'unknown' };
    } catch (error) {
      const failure = SmtpError.safeParse(error);
      const rejected = failure.success && (failure.data.code === 'EAUTH' ||
        (['EENVELOPE', 'EMESSAGE'].includes(failure.data.code ?? '') && failure.data.responseCode !== undefined));
      return { status: rejected ? 'failed' : 'unknown' };
    }
  };
}
