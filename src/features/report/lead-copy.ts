import type { ReportLeadIntent } from './lead-intent';

export const leadCopy = {
  save_report: {
    label: 'Email this report',
    description: 'Request a copy of the public report link by email.',
    consent: 'I agree to share my contact details to request this report by email.',
    receipt: 'Your report email request was received. You can also copy the report link.',
  },
  request_call: {
    label: 'Request a Meterline call',
    description: 'Leave your contact details to register interest in discussing this workload with Meterline.',
    consent: 'I agree to share my contact details for follow-up about a Meterline call.',
    receipt: 'Your interest in a Meterline call was recorded.',
  },
  price_alert: {
    label: 'Tell me about price drops',
    description: 'Register interest in future price-drop updates for this workload.',
    consent: 'I agree to share my contact details to register interest in price-drop updates.',
    receipt: 'Your interest in price-drop updates was recorded.',
  },
} satisfies Record<ReportLeadIntent, { label: string; description: string; consent: string; receipt: string }>;
