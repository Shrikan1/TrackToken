import { z } from 'zod';
import { CreateLeadRequest, type CreateLeadRequest as LeadPayload } from '@/lib/validation/contracts';
import type { ReportLeadIntent } from './lead-intent';

export type LeadFields = { email: string; company: string; role: string; spendBand: string; consent: boolean };
export type LeadErrors = Partial<Record<keyof LeadFields, string>>;

const fieldMessages = {
  email: 'Enter a valid email address.',
  company: 'Enter at most 120 characters for company.',
  role: 'Enter at most 120 characters for professional role.',
  spendBand: 'Choose one of the monthly spend ranges.',
  consent: 'Confirm your consent for this request.',
} satisfies Record<keyof LeadFields, string>;

export function prepareLeadRequest(reportSlug: string, intent: ReportLeadIntent, fields: LeadFields) {
  const result = CreateLeadRequest.safeParse({
    reportSlug, intent, consent: fields.consent, email: fields.email,
    company: fields.company.trim() || undefined,
    role: fields.role.trim() || undefined,
    spendBand: fields.spendBand || undefined,
  });
  if (result.success) return { payload: result.data, errors: {} as LeadErrors };

  const errors: LeadErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && Object.hasOwn(fieldMessages, field)) {
      const key = field as keyof LeadFields;
      errors[key] = fieldMessages[key];
    }
  }
  return { payload: undefined, errors };
}

const LeadReceipt = z.object({ data: z.object({ status: z.literal('received'), reportPath: z.string() }) });

type LeadOutcome =
  | { kind: 'received' }
  | { kind: 'limited'; retryAfterSeconds?: number }
  | { kind: 'error'; message: string };

export async function submitLead(payload: LeadPayload, signal: AbortSignal): Promise<LeadOutcome> {
  try {
    const response = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
    });
    if (response.status === 429) {
      const header = response.headers.get('Retry-After') ?? '';
      const seconds = /^\d{1,6}$/.test(header) ? Number(header) : 0;
      return { kind: 'limited', retryAfterSeconds: seconds || undefined };
    }
    if (response.status === 202) {
      const body: unknown = await response.json().catch(() => null);
      const receipt = LeadReceipt.safeParse(body);
      if (receipt.success && receipt.data.data.reportPath === `/report/${payload.reportSlug}`) return { kind: 'received' };
      return { kind: 'error', message: 'The request could not be confirmed. You can retry or copy the report link.' };
    }
    if (response.status === 400) return { kind: 'error', message: 'Check your contact details and consent, then try again.' };
    if (response.status === 404) return { kind: 'error', message: 'This report is unavailable. Open a saved report to make a new request.' };
    return { kind: 'error', message: 'Contact requests are temporarily unavailable. You can still share the public report link.' };
  } catch {
    return { kind: 'error', message: 'The request did not finish. Check your connection and try again.' };
  }
}
